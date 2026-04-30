/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI } from '@google/genai';
import { VectorChunk } from '../types';

// 内存中记录最近的系统日志，用于在 UI 显示
export const systemLogs: string[] = [];
function addLog(msg: string, type: 'info' | 'warn' | 'error' = 'info') {
  const timestamp = new Date().toLocaleTimeString();
  const logEntry = `[${timestamp}] ${msg}`;
  systemLogs.push(logEntry);
  if (systemLogs.length > 50) systemLogs.shift();
  
  if (type === 'error') console.error(logEntry);
  else if (type === 'warn') console.warn(logEntry);
  else console.info(logEntry);
}

/**
 * 重试机制
 */
async function withRetry<T>(fn: () => Promise<T>, retries = 2, delay = 1000): Promise<T> {
  try {
    return await fn();
  } catch (error: any) {
    if (retries <= 0) throw error;
    const errMsg = error.message?.toLowerCase() || '';
    if (errMsg.includes('429') || errMsg.includes('timeout') || errMsg.includes('network')) {
      addLog(`正在重试... 剩余次数: ${retries}`, 'warn');
      await new Promise(resolve => setTimeout(resolve, delay));
      return withRetry(fn, retries - 1, delay * 2);
    }
    throw error;
  }
}

/**
 * 通用 AI 推理调用 (LLM)
 */
async function callAI(
  prompt: string, 
  model: string, 
  apiKey: string, 
  endpoint?: string,
  config?: any,
  image?: { data: string, mimeType: string }
): Promise<string> {
  return withRetry(async () => {
    const finalKey = apiKey || (process.env.GEMINI_API_KEY as string);
    
    if (endpoint) {
      let baseEndpoint = endpoint.trim().replace(/\/$/, "");
      
      const isGoogle = baseEndpoint.toLowerCase().includes("googleapis.com");
      // 更加严谨的 v1 检查
      const hasV1 = /\/v1\/?$/.test(baseEndpoint) || baseEndpoint.toLowerCase().includes("/openai/v1");
      
      const isCustomProvider = baseEndpoint.includes("api") || 
                               baseEndpoint.includes("localhost") ||
                               baseEndpoint.includes("127.0.0.1") ||
                               /^(https?:\/\/)?(\d+\.){3}\d+/.test(baseEndpoint);

      if (!isGoogle && !hasV1 && isCustomProvider) {
        baseEndpoint += "/v1";
      }

      const fullUrl = `${baseEndpoint}/chat/completions`.replace(/([^:]\/)\/+/g, "$1"); // 移除双斜杠
      const messages = [];
      const safePrompt = prompt.replace(/[\u0000-\u0008\u000B-\u000C\u000E-\u001F\uFFFD]/g, '');

      if (image) {
        messages.push({
          role: "user",
          content: [
            { type: "text", text: safePrompt },
            { type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.data}` } }
          ]
        });
      } else {
        messages.push({ role: "user", content: safePrompt });
      }

      const payload = {
        model,
        messages,
        temperature: config?.temperature ?? 0.7,
        max_tokens: config?.maxTokens || 4096,
        stream: false
      };

      try {
        if (window.location.protocol === 'https:' && fullUrl.startsWith('http:')) {
          addLog(`检测到 Mixed Content: 您的地址是 HTTP 而本站是 HTTPS。`, 'error');
          addLog(`浏览器将拦截此请求！请在地址栏左侧锁定图标处“允许不安全内容”。`, 'warn');
        }
        
        addLog(`正在连接推理模型 (IP: ${fullUrl})`);
        addLog(`[DEBUG] 参数: Temperature=${config?.temperature ?? 0.7}, MaxTokens=${config?.maxTokens || 4096}`);
        addLog(`[DEBUG] 请求内容预览: "${safePrompt.substring(0, 50)}..." (长度: ${safePrompt.length})`);
        
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 180000); 

        const res = await fetch(fullUrl, {
          method: 'POST',
          mode: 'cors',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${finalKey}`
          },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);
        
        if (!res.ok) {
          const errorMsg = await res.text();
          addLog(`推理失败 HTTP ${res.status}: ${errorMsg}`, 'error');
          if (res.status === 404) {
            throw new Error(`[HTTP 404] 接口未找到。请检查 URL 是否正确。`);
          }
          throw new Error(`[HTTP ${res.status}] ${errorMsg}`);
        }

        const data = await res.json();
        const choice = data.choices?.[0];
        const content = choice?.message?.content || "";
        const finishReason = choice?.finish_reason;
        
        if (!content || content.trim().length === 0) {
          addLog(`[CRITICAL] 模型返回空内容。FinishReason: ${finishReason}`, 'error');
          addLog(`[DEBUG] 完整响应: ${JSON.stringify(data)}`, 'error');
          
          if (finishReason === 'length') {
            throw new Error(`模型响应被截断 (FinishReason: length)。即便设置了 128K，也请检查 LM Studio 的 [Request/Options] 中的 Max Tokens 是否设得过小。`);
          }
          if (finishReason === 'content_filter') {
            throw new Error(`响应被拦截 (FinishReason: content_filter)。触发了模型的安全策略。`);
          }
          throw new Error(`模型返回了空消息体。这通常是显存溢出、Context 设置太小或模型层加载损坏导致的。请尝试【Reload Model】并确认 GPU 占用。`);
        }
        
        addLog(`推理成功，返回长度: ${content.length} (原因: ${finishReason || 'stop'})`);
        return content;
      } catch (e: any) {
        if (e.name === 'AbortError') {
          addLog(`推理请求超时 (180s)`, 'error');
          throw new Error("模型响应超时 (180s)。说明请求已送达但对方电脑没能及时回复。");
        }
        if (e.message.includes('Failed to fetch') || e.name === 'TypeError') {
          addLog(`无法连接到目标 IP: ${fullUrl}`, 'error');
          throw new Error(`无法连接到目标 IP (Failed to fetch)。\n\n**致命原因：Mixed Content (混合内容拦截)**\n由于本站是 HTTPS，你的地址是 HTTP。\n请点击 Chrome 地址栏左侧锁头 -> 网站设置 -> 不安全内容 -> 允许。`);
        }
        addLog(`推理异常: ${e.message}`, 'error');
        throw e;
      }
    }

    // Google Gemini
    if (!finalKey) throw new Error("Missing API Key.");
    const ai = new GoogleGenAI({ apiKey: finalKey });
    let result;
    if (image) {
      result = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { data: image.data, mimeType: image.mimeType } }] }],
        config: { temperature: config?.temperature }
      });
    } else {
      result = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { temperature: config?.temperature }
      });
    }
    return (result as any).response.text();
  });
}

/**
 * 通用 Embedding 调用
 */
async function callEmbed(text: string, model: string, apiKey: string, endpoint?: string): Promise<number[]> {
  return withRetry(async () => {
    const finalKey = apiKey || (process.env.GEMINI_API_KEY as string);

    if (endpoint) {
      let baseUrl = endpoint.trim().replace(/\/$/, "");
      const isGoogle = baseUrl.toLowerCase().includes("googleapis.com");
      const hasV1 = /\/v1\/?$/.test(baseUrl) || baseUrl.toLowerCase().includes("/v1/");
      
      const isCustomProvider = baseUrl.includes("api") || 
                               baseUrl.includes("localhost") || 
                               baseUrl.includes("127.0.0.1") ||
                               /^(https?:\/\/)?(\d+\.){3}\d+/.test(baseUrl);

      if (!isGoogle && !hasV1 && isCustomProvider) {
        baseUrl += "/v1";
      }

      const fullUrl = `${baseUrl}/embeddings`.replace(/([^:]\/)\/+/g, "$1");

      try {
        addLog(`发送向量化请求: ${fullUrl}`);
        const res = await fetch(fullUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${finalKey}`
          },
          body: JSON.stringify({ input: text, model })
        });

        if (!res.ok) {
          const body = await res.text();
          addLog(`向量化失败 HTTP ${res.status}: ${body}`, 'error');
          throw new Error(`Embedding 失败 [HTTP ${res.status}]`);
        }
        
        const data = await res.json();
        const embedding = data.data?.[0]?.embedding || data.embedding;
        addLog(`向量化成功`);
        return embedding;
      } catch (e: any) {
        addLog(`向量化异常: ${e.message}`, 'error');
        throw new Error(`向量化失败。原因可能同上：浏览器拦截或 LM Studio 没加载 Embedding 模型。`);
      }
    }

    const ai = new GoogleGenAI({ apiKey: finalKey });
    const result = await ai.models.embedContent({
      model,
      contents: [{ parts: [{ text }] }]
    });
    return (result as any).embeddings[0].values;
  });
}

export function semanticSplit(text: string, maxChunkSize: number, overlap: number): string[] {
  const chunks: string[] = [];
  const paragraphs = text.split(/\n\n+/);
  let currentChunk = "";

  for (const para of paragraphs) {
    if (para.length > maxChunkSize) {
      const sentences = para.split(/[。！？\.!\?\n]/);
      for (const sentence of sentences) {
        if ((currentChunk + sentence).length > maxChunkSize) {
          if (currentChunk) chunks.push(currentChunk.trim());
          currentChunk = currentChunk.slice(-overlap) + sentence;
        } else {
          currentChunk += (currentChunk ? " " : "") + sentence;
        }
      }
    } else {
      if ((currentChunk + para).length > maxChunkSize) {
        if (currentChunk) chunks.push(currentChunk.trim());
        currentChunk = currentChunk.slice(-overlap) + para;
      } else {
        currentChunk += (currentChunk ? "\n\n" : "") + para;
      }
    }
  }

  if (currentChunk.trim()) chunks.push(currentChunk.trim());
  return chunks;
}

export async function askGemini(
  prompt: string, 
  model: string, 
  embeddingModel: string,
  localKB: VectorChunk[],
  config?: {
    apiKey?: string,
    apiEndpoint?: string,
    embedApiKey?: string,
    embedApiEndpoint?: string,
    temperature?: number,
    topP?: number,
    maxTokens?: number,
    history?: { role: 'user' | 'assistant', content: string }[]
  }
): Promise<{ text: string, citations: any[] }> {
  try {
    let finalContext = "";
    let citations: any[] = [];
    
    if (embeddingModel && localKB.length > 0) {
      // --- ADVANCED STEP 1: QUERY REFINEMENT (AGENTIC LITE) ---
      addLog(`[AGENT] 正在分析用户意图并优化搜索查询...`);
      const searchPlannerPrompt = `你是一个语义搜索专家。用户的原始提问是: "${prompt}"
请基于背景知识（如果有）和历史对话，将上述问题拆解或改写为 1 到 2 个最适合在文档中进行向量匹配的关键字查询。
只需返回查询列表，每行一个。不要有其他解释。`;
      
      let refinedQueries = [prompt];
      try {
        const refinedQueriesRaw = await callAI(searchPlannerPrompt, model, config?.apiKey || "", config?.apiEndpoint, { temperature: 0.1 });
        const generated = refinedQueriesRaw.split('\n').map(q => q.replace(/^\d+\.\s*/, '').trim()).filter(q => q.length > 2 && q.length < 50);
        refinedQueries = Array.from(new Set([prompt, ...generated])).slice(0, 3);
        addLog(`[AGENT] 生成搜索计划: ${refinedQueries.join(' | ')}`);
      } catch (e) {
        addLog(`[AGENT] 查询改写失败，将使用原始提问进行搜索。`, 'warn');
      }

      // --- 性能优化：建立临时文件索引以加速邻近片段查找 ---
      const kbIndexMap = new Map<string, VectorChunk>();
      localKB.forEach(c => kbIndexMap.set(`${c.fileId}_${c.metadata?.index}`, c));

      const allTopChunks: (VectorChunk & { score: number })[] = [];

      for (const query of refinedQueries) {
        addLog(`RAG Step 1: 正在搜索关键信息 (${query.substring(0, 20)}...)`);
        const queryEmbed = await callEmbed(query, embeddingModel, config?.embedApiKey || "", config?.embedApiEndpoint);
        
        // 提取查询核心词，用于精确匹配加权
        const queryWords = query.toLowerCase().split(/[\s,，.。:：/、]+/).filter(w => w.length > 1);

        const similarities = localKB.map(chunk => {
          // 向量分 (0-1)
          const dot = chunk.embedding.reduce((acc, val, i) => acc + val * (queryEmbed[i] || 0), 0);
          const mag1 = Math.sqrt(chunk.embedding.reduce((acc, val) => acc + val * val, 0));
          const mag2 = Math.sqrt(queryEmbed.reduce((acc, val) => acc + val * val, 0));
          const cosineScore = (mag1 > 0 && mag2 > 0) ? dot / (mag1 * mag2) : 0;

          // 关键词分 (0.05 per match)
          let keywordBoost = 0;
          const chunkLower = chunk.content.toLowerCase();
          for (const word of queryWords) {
            if (chunkLower.includes(word)) keywordBoost += 0.08; 
          }

          return { ...chunk, score: cosineScore + keywordBoost };
        });

        const top = similarities
          .filter(c => c.score > 0.1) 
          .sort((a, b) => b.score - a.score)
          .slice(0, 8); 
        
        allTopChunks.push(...top);
      }

      // 去重
      const uniqueMap = new Map();
      allTopChunks.forEach(item => {
        if (!uniqueMap.has(item.id) || uniqueMap.get(item.id).score < item.score) {
          uniqueMap.set(item.id, item);
        }
      });
      
      const uniqueChunks = Array.from(uniqueMap.values())
        .sort((a, b) => b.score - a.score)
        .slice(0, 8);

      // --- ADVANCED STEP 2: CONTEXT EXPANSION (SIBLING CHUNKS) ---
      addLog(`RAG Step 2: 正在执行上下文增强 (利用索引加速)...`);
      const expandedMap = new Map<string, VectorChunk & { score: number }>();
      
      for (const chunk of uniqueChunks) {
        expandedMap.set(chunk.id, chunk);
        if (chunk.metadata) {
          const { index } = chunk.metadata;
          // 使用 O(1) 索引查找前后文
          const prev = kbIndexMap.get(`${chunk.fileId}_${index - 1}`);
          const next = kbIndexMap.get(`${chunk.fileId}_${index + 1}`);
          
          if (prev && !expandedMap.has(prev.id)) {
            expandedMap.set(prev.id, { ...prev, score: chunk.score * 0.9 }); 
          }
          if (next && !expandedMap.has(next.id)) {
            expandedMap.set(next.id, { ...next, score: chunk.score * 0.9 });
          }
        }
      }

      // 按文件和索引排序，保持逻辑连贯
      const finalChunks = Array.from(expandedMap.values()).sort((a, b) => {
        if (a.fileName === b.fileName && a.metadata && b.metadata) {
          return a.metadata.index - b.metadata.index;
        }
        return (b.score || 0) - (a.score || 0);
      });

      finalContext = finalChunks.map(c => `[文件: ${c.fileName}] ${c.content}`).join('\n---\n');
      addLog(`检索到 ${uniqueChunks.length} 个核心点，增强后共 ${finalChunks.length} 个片段`);
      citations = uniqueChunks.map(c => ({ 
        chunk: c.content, 
        fileName: c.fileName,
        fileId: c.fileId,
        metadata: c.metadata
      }));
    }

    const systemPrompt = `你是一个专业的车载技术文档分析师。请始终使用【简体中文】回答。
你可以基于提供的【背景信息】进行深度分析。如果背景信息中有跨文档的引用（例如：关联需求号、图表引用），请务必在回答中指出这种关联。
如果背景信息不足以回答问题，请诚实说明，并尝试根据已知信息给出专业建议。`;

    let finalPrompt = `${systemPrompt}\n\n【背景信息】:\n${finalContext || "无相关背景信息"}\n\n`;
    
    if (config?.history && config.history.length > 0) {
      config.history.slice(-6).forEach(h => {
        finalPrompt += `${h.role === 'user' ? '用户' : '助手'}: ${h.content}\n`;
      });
    }

    finalPrompt += `\n用户提问: ${prompt}\n\n深度分析回答:`;

    addLog(`RAG Step 3: 发送最终请求到推理引擎 (${model})`);
    const text = await callAI(finalPrompt, model, config?.apiKey || "", config?.apiEndpoint, config);

    return { text, citations };
  } catch (error: any) {
    addLog(`核心请求链错误: ${error.message}`, 'error');
    throw error;
  }
}

export async function embedText(text: string, model: string, apiKey: string, endpoint?: string): Promise<number[]> {
  return callEmbed(text, model, apiKey, endpoint);
}

export async function analyzeDiagram(structure: any, model: string, apiKey: string, endpoint?: string): Promise<string> {
  const prompt = `你是一个资深车载EE架构师。请分析下方幻灯片的结构化数据：
[数据内容]: ${JSON.stringify(structure)}

要求：
1. 提取所有技术指标、时间阈值（如 xms）、错误代码（如 DTC xxx）。
2. 描述 Shapes 之间的逻辑关系与连线逻辑。
3. 重点转换表格（Tables）为逻辑描述。
4. 使用专业的中文技术文档语言。`;
  return callAI(prompt, model, apiKey, endpoint, { temperature: 0.1 });
}

export async function analyzeVision(image: string, model: string, context: string, apiKey: string, endpoint?: string): Promise<string> {
  try {
    const base64Data = image.split(',')[1] || image;
    const prompt = `参考：${context}\n分析图示。`;
    return await callAI(prompt, model, apiKey, endpoint, {}, { data: base64Data, mimeType: 'image/png' });
  } catch (error: any) {
    addLog(`视觉分析组件异常: ${error.message}`, 'warn');
    return ""; // Return empty to allow the main parser to continue
  }
}
