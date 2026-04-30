const { app, BrowserWindow, ipcMain, net } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    title: "AutoRAG Automotive Console",
    webPreferences: {
      nodeIntegration: true, // 为了简化 IPC 交互
      contextIsolation: false
    }
  });

  const distPath = path.join(__dirname, 'dist');
  const indexPath = path.join(distPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    mainWindow.loadFile(indexPath);
  } else {
    mainWindow.loadURL('http://localhost:3000');
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// 使用原生 IPC 通信代替 Express 服务器，彻底消灭依赖丢失问题
ipcMain.handle('chat-proxy', async (event, { message, context, model, apiKey, endpoint, temperature, maxTokens }) => {
  // 智能修正路径
  let baseUrl = (endpoint || 'http://127.0.0.1:1234').replace(/\/$/, '');
  baseUrl = baseUrl.replace(/\/models$/, '').replace(/\/chat\/completions$/, '').replace(/\/v1$/, '');
  const targetUrl = `${baseUrl}/v1/chat/completions`;

  return new Promise((resolve, reject) => {
    const request = net.request({
      method: 'POST',
      url: targetUrl,
    });

    request.setHeader('Content-Type', 'application/json');
    request.setHeader('Authorization', `Bearer ${apiKey || ''}`);

    request.on('response', (response) => {
      let body = '';
      response.on('data', (chunk) => {
        body += chunk;
      });
      response.on('end', () => {
        try {
          console.log(`[IPC Proxy] Status: ${response.statusCode}, Body snippet: ${body.substring(0, 100)}`);
          const data = JSON.parse(body);
          if (response.statusCode === 200 && data.choices && data.choices[0] && data.choices[0].message) {
            const content = data.choices[0].message.content;
            if (!content || content.trim() === '') {
              resolve("模型返回了空内容。这可能是因为上下文（Context）限制过于严格，模型认为文档中没有相关信息。您可以尝试换一个更通用的问题。");
            } else {
              resolve(content);
            }
          } else {
            console.error(`[IPC Proxy] Invalid response format or error:`, body);
            resolve(`模型服务返回错误 (${response.statusCode})。请检查 LM Studio 的日志，确保模型已加载并正常工作。`);
          }
        } catch (e) {
          console.error(`[IPC Proxy] Parse error:`, body);
          resolve(`解析模型响应失败。原始数据: ${body}`);
        }
      });
    });

    request.on('error', (err) => {
      reject(err);
    });

    request.write(JSON.stringify({
      model: model || 'default-model',
      messages: [
        { 
          role: 'system', 
          content: `You are an expert automotive RAG assistant. 
Strict Grounding Rules:
1. ONLY use the provided context to answer. 
2. If the context is insufficient or the information is missing, clearly state: "The provided document does not contain this information."
3. DO NOT use external pre-trained knowledge or guess.
4. DO NOT provide any information that contradicts the context.
5. All key findings MUST include their Requirement ID if available.

Context: ${context || 'Empty context provided.'}` 
        },
        { role: 'user', content: message }
      ],
      temperature: 0.1, // 降低随机性，确保回答稳健
      max_tokens: maxTokens || 2048
    }));

    request.end();
  });
});

app.whenReady().then(() => {
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
