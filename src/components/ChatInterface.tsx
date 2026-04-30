import { useState, useRef, useEffect } from 'react';
import { 
  Send, 
  Trash2, 
  Quote,
  Loader2,
  BrainCircuit,
  CornerDownLeft,
  XCircle,
  FileText
} from 'lucide-react';
import { Message, Citation, Language, VectorChunk } from '../types';
import { askGemini } from '../lib/gemini';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { translations } from '../lib/i18n';
import Markdown from 'react-markdown';

interface ChatInterfaceProps {
  lang: Language;
  model: string;
  apiKey?: string;
  apiEndpoint?: string;
  embedApiKey?: string;
  embedApiEndpoint?: string;
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  embeddingModel: string;
  localKB: VectorChunk[];
}

export function ChatInterface({ 
  lang, 
  model, 
  embeddingModel,
  apiKey, 
  apiEndpoint,
  embedApiKey,
  embedApiEndpoint,
  temperature,
  topP,
  maxTokens,
  localKB
}: ChatInterfaceProps) {
  const [input, setInput] = useState('');
  const [activeCitation, setActiveCitation] = useState<Citation | null>(null);
  const t = translations[lang];

  // 从本地缓存加载聊天记录，确保持久化
  const [messages, setMessagesState] = useState<Message[]>(() => {
    const saved = localStorage.getItem('rag_chat_history');
    if (saved) return JSON.parse(saved);
    return [
      {
        id: '1',
        role: 'assistant',
        content: lang === 'zh' ? '系统已就绪。正在访问车载知识库... 我能为您提供哪些关于需求或系统架构的帮助？' : 'System Initialized. Accessing automotive knowledge base... How can I assist with your requirements or system architecture today?',
        timestamp: new Date(),
      }
    ];
  });

  const setMessages = (newMsgs: Message[] | ((prev: Message[]) => Message[])) => {
    setMessagesState(prev => {
      const next = typeof newMsgs === 'function' ? newMsgs(prev) : newMsgs;
      localStorage.setItem('rag_chat_history', JSON.stringify(next));
      return next;
    });
  };

  const deleteMessage = (id: string) => {
    setMessages(prev => prev.filter(m => m.id !== id));
  };
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    setActiveCitation(null);
    const userMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input,
      timestamp: new Date(),
    };

    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const history = messages.slice(-6).map(m => ({ 
        role: m.role as 'user' | 'assistant', 
        content: m.content 
      }));

      const { text, citations } = await askGemini(
        input, 
        model, 
        embeddingModel, 
        localKB,
        {
          apiKey, 
          apiEndpoint,
          embedApiKey,
          embedApiEndpoint,
          temperature, 
          topP, 
          maxTokens,
          history
        }
      );

      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: text,
        citations: citations,
        timestamp: new Date(),
      };

      setMessages(prev => [...prev, assistantMsg]);
    } catch (error: any) {
      console.error('Chat error:', error);
      const errMsg = error.message || String(error);
      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `❌ **请求失败 Error**\n\n${errMsg}\n\n**建议操作：**\n1. 确认 LM Studio 是否已【Load】推理模型？\n2. 检查推理服务的端口（通常为 1234）是否正确？\n3. 如果长时间没响应，尝试重启 LM Studio 的 Server。`,
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, assistantMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0d1117] relative">
      {/* Session Header */}
      <header className="px-6 py-4 flex items-center justify-between border-b border-brand-border bg-brand-element z-10 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-[10px] font-mono text-blue-400 font-bold uppercase tracking-widest bg-blue-500/5 px-2 py-1 rounded border border-blue-500/20">
            <CornerDownLeft className="w-3 h-3" />
            ST-SESSION: {new Date().getFullYear()}
          </div>
        </div>
        <div className="flex items-center gap-4">
          <p className="text-[9px] text-gray-600 font-mono uppercase tracking-[0.3em] font-bold">
            {t.traceability_mode}
          </p>
          <button 
            className="p-1.5 text-gray-500 hover:text-red-400 hover:bg-red-900/10 rounded transition-all" 
            onClick={() => setMessages([])}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Container */}
      <div className="flex flex-1 min-h-0 relative">
        <div 
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-8 space-y-10 scrollbar-thin scrollbar-thumb-brand-border"
        >
          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                className={cn(
                  "flex gap-3 sm:gap-6",
                  msg.role === 'user' ? "flex-row" : "flex-row"
                )}
              >
                <div className={cn(
                  "w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-[8px] sm:text-[10px] font-bold shrink-0 shadow-lg border mt-1",
                  msg.role === 'user' ? "bg-brand-element border-brand-border text-gray-500" : "bg-blue-600 border-blue-500 text-white"
                )}>
                  {msg.role === 'user' ? 'USER' : 'AIRC'}
                </div>

                <div className="flex flex-col gap-4 max-w-full sm:max-w-[800px] flex-1 min-w-0">
                  <div className={cn(
                    "text-[11px] sm:text-xs leading-relaxed text-gray-200 markdown-body break-words group/msg relative",
                    msg.role === 'user' ? "opacity-90" : ""
                  )}>
                    <Markdown>{msg.content}</Markdown>
                    {msg.id !== '1' && (
                      <button 
                        onClick={() => deleteMessage(msg.id)}
                        className="absolute -right-8 top-0 opacity-0 group-hover/msg:opacity-100 p-1 text-gray-600 hover:text-red-400 transition-all"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-brand-border/30">
                      {msg.citations.map((cite, i) => (
                        <button 
                          key={i}
                          onClick={() => setActiveCitation(cite)}
                          className={cn(
                            "group flex items-center gap-2 text-[9px] px-3 py-1.5 rounded border font-mono tracking-tighter transition-all",
                            activeCitation?.chunk === cite.chunk 
                              ? "bg-blue-600 border-blue-500 text-white" 
                              : "bg-brand-sub/50 border-brand-border text-blue-400 hover:border-blue-500/50"
                          )}
                        >
                          <Quote className="w-2.5 h-2.5 opacity-50" />
                          REF: {cite.fileName} {cite.requirementId ? `[${cite.requirementId}]` : ''}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {isLoading && (
            <div className="flex items-center gap-4 text-blue-400 ml-16">
              <div className="flex gap-1">
                <motion.div animate={{ scale: [1, 1.5, 1] }} transition={{ repeat: Infinity, duration: 1 }} className="w-1.5 h-1.5 bg-blue-500 rounded-full" />
                <motion.div animate={{ scale: [1, 1.5, 1] }} transition={{ repeat: Infinity, duration: 1, delay: 0.2 }} className="w-1.5 h-1.5 bg-blue-500 rounded-full" />
                <motion.div animate={{ scale: [1, 1.5, 1] }} transition={{ repeat: Infinity, duration: 1, delay: 0.4 }} className="w-1.5 h-1.5 bg-blue-500 rounded-full" />
              </div>
              <span className="text-[10px] font-mono animate-pulse uppercase tracking-[0.3em] font-bold">{t.processing}</span>
            </div>
          )}
        </div>

        {/* Citation Preview Panel */}
        <AnimatePresence>
          {activeCitation && (
            <motion.div 
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              className="w-[300px] lg:w-[400px] bg-brand-element border-l border-brand-border p-6 fixed lg:relative inset-y-0 right-0 z-20 shadow-2xl flex flex-col"
            >
              <div className="flex items-center justify-between mb-6 shrink-0">
                <div className="flex items-center gap-2 text-blue-400">
                  <FileText className="w-4 h-4" />
                  <span className="text-[10px] font-bold uppercase tracking-widest">{t.source_snippet}</span>
                </div>
                <button 
                  onClick={() => setActiveCitation(null)}
                  className="p-1 hover:bg-gray-800 rounded transition-colors text-gray-500"
                >
                  <XCircle className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto pr-2 scrollbar-thin">
                <div className="flex flex-col gap-4">
                  <div className="space-y-1">
                    <p className="text-[9px] text-gray-500 font-mono uppercase tracking-tighter">{t.target_file}</p>
                    <p className="text-[11px] font-bold text-blue-300 font-mono">{activeCitation.fileName}</p>
                  </div>
                  {activeCitation.requirementId && (
                    <div className="space-y-1">
                      <p className="text-[9px] text-gray-500 font-mono uppercase tracking-tighter">{t.req_id}</p>
                      <p className="text-[11px] font-bold text-orange-400 font-mono">{activeCitation.requirementId}</p>
                    </div>
                  )}
                  <div className="p-4 bg-black/50 border border-brand-border rounded-lg">
                    <p className="text-[11px] leading-relaxed text-gray-400 italic font-serif">
                      "{activeCitation.chunk}"
                    </p>
                  </div>
                </div>
              </div>
              <div className="mt-6 pt-6 border-t border-brand-border shrink-0">
                <button className="w-full py-2 bg-brand-sub border border-brand-border rounded-lg text-[9px] font-bold uppercase tracking-widest text-gray-400 hover:text-white transition-colors">
                  {t.open_original}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Input Stage */}
      <footer className="px-8 py-6 border-t border-brand-border bg-brand-element z-10 shrink-0">
        <div className="max-w-[1000px] mx-auto relative group">
          <div className="absolute -left-12 top-1/2 -translate-y-1/2 hidden lg:flex items-center gap-2">
            <BrainCircuit className="w-5 h-5 text-gray-700 group-focus-within:text-blue-600 transition-colors" />
          </div>
          
          <div className="relative flex items-center gap-3">
            <div className="relative flex-1">
              <input 
                type="text" 
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                placeholder={t.chat_placeholder}
                className="w-full bg-brand-sub border border-brand-border rounded-xl py-4 px-6 pr-24 text-[13px] text-white focus:outline-none focus:border-blue-500/50 focus:bg-brand-element transition-all shadow-xl"
              />
              <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-3">
                {input && (
                  <button onClick={() => setInput('')} className="p-1 hover:text-gray-300 text-gray-600 transition-colors">
                    <XCircle className="w-4 h-4" />
                  </button>
                )}
                <div className="h-4 w-[1px] bg-brand-border" />
                <button 
                  onClick={handleSend}
                  disabled={isLoading || !input.trim()}
                  className="p-2 bg-blue-600 text-white rounded-lg hover:bg-blue-500 disabled:opacity-30 disabled:bg-gray-800 transition-all shadow-lg"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

