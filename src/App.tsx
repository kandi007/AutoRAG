/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Database, 
  MessageSquare, 
  Settings, 
  ShieldCheck, 
  Cpu, 
  Menu, 
  X, 
  FileCode, 
  FileText, 
  Activity,
  Layers
} from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { FileParser } from './components/FileParser';
import { ChatInterface } from './components/ChatInterface';
import { FileSource, Language, VectorChunk } from './types';
import { cn } from './lib/utils';
import { translations } from './lib/i18n';

export default function App() {
  const [lang, setLang] = useState<Language>('zh');
  const [activeTab, setActiveTab] = useState<'files' | 'chat'>('files');
  const t = translations[lang];

  const [files, setFilesState] = useState<FileSource[]>(() => {
    const saved = localStorage.getItem('rag_files');
    return saved ? JSON.parse(saved) : [];
  });

  const setFiles = (newFiles: FileSource[] | ((prev: FileSource[]) => FileSource[])) => {
    if (typeof newFiles === 'function') {
      setFilesState(prev => {
        const next = newFiles(prev);
        localStorage.setItem('rag_files', JSON.stringify(next));
        return next;
      });
    } else {
      setFilesState(newFiles);
      localStorage.setItem('rag_files', JSON.stringify(newFiles));
    }
  };
  const [temperature, setTemperature] = useState(parseFloat(localStorage.getItem('rag_temp') || '0.3'));
  const [topP, setTopP] = useState(parseFloat(localStorage.getItem('rag_top_p') || '0.9'));
  const [maxTokens, setMaxTokens] = useState(parseInt(localStorage.getItem('rag_max_tokens') || '2048'));

  const [localKB, setLocalKB] = useState<VectorChunk[]>([]);

  useEffect(() => {
    // 自动加载持久化的知识库 (IndexedDB)
    import('./lib/db').then(db => {
      db.getAllChunks().then(chunks => {
        if (chunks && chunks.length > 0) {
          setLocalKB(chunks);
        }
      });
    });
  }, []);

  const updateLocalKB = (knowledge: VectorChunk[]) => {
    setLocalKB(prev => {
      const next = [...prev, ...knowledge];
      // 保存到 IndexedDB 以应对大容量需求
      import('./lib/db').then(db => db.saveChunks(knowledge));
      return next;
    });
  };

  const clearAppContent = () => {
    setFiles([]);
    setLocalKB([]);
    localStorage.removeItem('rag_files');
    localStorage.removeItem('rag_chat_history');
    import('./lib/db').then(db => db.clearDB()).then(() => {
      window.location.reload();
    });
  };
  
  const [models, setModelsState] = useState<string[]>(() => {
    const saved = localStorage.getItem('rag_models');
    return saved ? JSON.parse(saved) : ['gemini-1.5-pro', 'gemini-1.5-flash', 'qwen2-72b-instruct', 'deepseek-coder-v2'];
  });

  const [embedModels, setEmbedModelsState] = useState<string[]>(() => {
    const saved = localStorage.getItem('rag_embed_models');
    return saved ? JSON.parse(saved) : ['text-embedding-004', 'text-embedding-3-small', 'text-embedding-3-large', 'bge-large-zh-v1.5'];
  });
  
  const [model, setModelState] = useState(localStorage.getItem('rag_active_model') || 'gemini-1.5-pro');
  const [embeddingModel, setEmbeddingModelState] = useState(localStorage.getItem('rag_embed_model') || 'text-embedding-004');
  
  const [apiKey, setApiKeyState] = useState(localStorage.getItem('rag_api_key') || '');
  const [apiEndpoint, setApiEndpointState] = useState(localStorage.getItem('rag_api_endpoint') || '');
  
  const [embedApiKey, setEmbedApiKeyState] = useState(localStorage.getItem('rag_embed_api_key') || '');
  const [embedApiEndpoint, setEmbedApiEndpointState] = useState(localStorage.getItem('rag_embed_api_endpoint') || '');

  const [currentChunkSize, setChunkSizeState] = useState(parseInt(localStorage.getItem('rag_chunk_size') || '1000'));
  const [currentChunkOverlap, setChunkOverlapState] = useState(parseInt(localStorage.getItem('rag_chunk_overlap') || '200'));

  const setModels = (ml: string[]) => {
    setModelsState(ml);
    localStorage.setItem('rag_models', JSON.stringify(ml));
  };

  const setEmbedModels = (ml: string[]) => {
    setEmbedModelsState(ml);
    localStorage.setItem('rag_embed_models', JSON.stringify(ml));
  };

  const setModel = (m: string) => {
    setModelState(m);
    localStorage.setItem('rag_active_model', m);
  };

  const setEmbeddingModel = (m: string) => {
    setEmbeddingModelState(m);
    localStorage.setItem('rag_embed_model', m);
  };

  const setApiKey = (k: string) => {
    setApiKeyState(k);
    localStorage.setItem('rag_api_key', k);
  };

  const setApiEndpoint = (e: string) => {
    setApiEndpointState(e);
    localStorage.setItem('rag_api_endpoint', e);
  };

  const setEmbedApiKey = (k: string) => {
    setEmbedApiKeyState(k);
    localStorage.setItem('rag_embed_api_key', k);
  };

  const setEmbedApiEndpoint = (e: string) => {
    setEmbedApiEndpointState(e);
    localStorage.setItem('rag_embed_api_endpoint', e);
  };

  const setChunkSize = (s: number) => {
    setChunkSizeState(s);
    localStorage.setItem('rag_chunk_size', s.toString());
  };

  const setChunkOverlap = (o: number) => {
    setChunkOverlapState(o);
    localStorage.setItem('rag_chunk_overlap', o.toString());
  };
  
  const updateTemp = (v: number) => {
    setTemperature(v);
    localStorage.setItem('rag_temp', v.toString());
  };

  const updateChunk = (v: number) => {
    setChunkSize(v);
  };

  const updateOverlap = (v: number) => {
    setChunkOverlap(v);
  };

  const updateTopP = (v: number) => {
    setTopP(v);
    localStorage.setItem('rag_top_p', v.toString());
  };

  const updateMaxTokens = (v: number) => {
    setMaxTokens(v);
    localStorage.setItem('rag_max_tokens', v.toString());
  };

  return (
    <div className="flex h-screen bg-brand-bg text-[#E6EDF3] font-sans overflow-hidden">
      {/* Industrial Side Rail */}
      <Sidebar 
        lang={lang}
        setLang={setLang}
        model={model} 
        setModel={setModel}
        apiKey={apiKey}
        setApiKey={setApiKey}
        apiEndpoint={apiEndpoint}
        setApiEndpoint={setApiEndpoint}
        embeddingModel={embeddingModel}
        setEmbeddingModel={setEmbeddingModel}
        embedApiKey={embedApiKey}
        setEmbedApiKey={setEmbedApiKey}
        embedApiEndpoint={embedApiEndpoint}
        setEmbedApiEndpoint={setEmbedApiEndpoint}
        chunkSize={currentChunkSize}
        setChunkSize={updateChunk}
        chunkOverlap={currentChunkOverlap}
        setChunkOverlap={updateOverlap}
        models={models}
        setModels={setModels}
        embedModels={embedModels}
        setEmbedModels={setEmbedModels}
        temperature={temperature}
        setTemperature={updateTemp}
        topP={topP}
        setTopP={updateTopP}
        maxTokens={maxTokens}
        setMaxTokens={updateMaxTokens}
      />

      {/* Main Container */}
      <main className="flex-1 flex flex-col min-w-0 border-l border-brand-border bg-brand-sub">
        {/* Header Bar */}
        <header className="h-14 border-b border-brand-border flex items-center justify-between px-6 bg-brand-element shrink-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Cpu className="w-5 h-5 text-blue-400 shrink-0" />
            <h1 className="font-sans text-[11px] tracking-tight uppercase font-bold text-gray-100 truncate">
              {t.title} / <span className="text-blue-400 font-mono text-[9px] opacity-70">本地专业版</span>
            </h1>
          </div>
          
          <div className="flex items-center gap-4 shrink-0">
            <div className="flex bg-brand-sub p-1 rounded gap-1">
              <button 
                onClick={() => setActiveTab('files')}
                className={cn(
                  "px-4 py-1.5 rounded text-[10px] font-bold uppercase transition-all whitespace-nowrap",
                  activeTab === 'files' ? "bg-blue-600 text-white" : "text-gray-400 hover:text-gray-200"
                )}
              >
                {t.processor}
              </button>
              <button 
                onClick={() => setActiveTab('chat')}
                className={cn(
                  "px-4 py-1.5 rounded text-[10px] font-bold uppercase transition-all whitespace-nowrap",
                  activeTab === 'chat' ? "bg-blue-600 text-white" : "text-gray-400 hover:text-gray-200"
                )}
              >
                {t.validation}
              </button>
            </div>
            
            <div className="flex items-center gap-4 text-[9px] font-mono border-l border-brand-border pl-6">
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]" />
                <span className="text-gray-400 uppercase tracking-tighter hidden sm:inline">{t.vector_sync}</span>
              </div>
              <button className="bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold px-3 py-1.5 rounded transition-all uppercase whitespace-nowrap">
                {t.export_report}
              </button>
            </div>
          </div>
        </header>

        {/* Content Area */}
        <div className="flex-1 overflow-hidden relative">
          <AnimatePresence mode="wait">
            {activeTab === 'files' ? (
              <motion.div 
                key="files"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.2 }}
                className="h-full p-6"
              >
                <FileParser 
                  lang={lang} 
                  files={files} 
                  setFiles={setFiles} 
                  activeModel={model} 
                  embeddingModel={embeddingModel}
                  apiKey={apiKey} 
                  apiEndpoint={apiEndpoint}
                  embedApiKey={embedApiKey}
                  embedApiEndpoint={embedApiEndpoint}
                  chunkSize={currentChunkSize}
                  chunkOverlap={currentChunkOverlap}
                  onExtracted={updateLocalKB}
                  onClear={clearAppContent}
                />
              </motion.div>
            ) : (
              <motion.div 
                key="chat"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.2 }}
                className="h-full"
              >
                <ChatInterface 
                  lang={lang} 
                  model={model} 
                  embeddingModel={embeddingModel}
                  apiKey={apiKey} 
                  apiEndpoint={apiEndpoint}
                  embedApiKey={embedApiKey}
                  embedApiEndpoint={embedApiEndpoint}
                  temperature={temperature}
                  topP={topP}
                  maxTokens={maxTokens}
                  localKB={localKB}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}


