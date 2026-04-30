import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Cpu, 
  Database,
  Sliders, 
  Globe, 
  Settings, 
  ChevronRight, 
  Plus, 
  Trash2, 
  ShieldCheck, 
  Scale, 
  Sparkles,
  Info,
  Eye,
  EyeOff,
  Terminal,
  RefreshCcw,
  Copy
} from 'lucide-react';
import { cn } from '../lib/utils';
import { translations, Language } from '../lib/i18n';
import { systemLogs } from '../lib/gemini';

interface SidebarProps {
  lang: Language;
  setLang: (l: Language) => void;
  model: string;
  setModel: (m: string) => void;
  apiKey: string;
  setApiKey: (k: string) => void;
  apiEndpoint: string;
  setApiEndpoint: (e: string) => void;
  embeddingModel: string;
  setEmbeddingModel: (m: string) => void;
  embedApiKey: string;
  setEmbedApiKey: (k: string) => void;
  embedApiEndpoint: string;
  setEmbedApiEndpoint: (e: string) => void;
  chunkSize: number;
  setChunkSize: (s: number) => void;
  chunkOverlap: number;
  setChunkOverlap: (o: number) => void;
  models: string[];
  setModels: (ml: string[]) => void;
  embedModels: string[];
  setEmbedModels: (ml: string[]) => void;
  temperature: number;
  setTemperature: (t: number) => void;
  topP: number;
  setTopP: (p: number) => void;
  maxTokens: number;
  setMaxTokens: (m: number) => void;
}

export function Sidebar({ 
  lang,
  setLang,
  model, 
  setModel, 
  embeddingModel,
  setEmbeddingModel,
  embedApiKey,
  setEmbedApiKey,
  embedApiEndpoint,
  setEmbedApiEndpoint,
  models,
  setModels,
  embedModels,
  setEmbedModels,
  apiKey,
  setApiKey,
  apiEndpoint,
  setApiEndpoint,
  temperature, 
  setTemperature, 
  chunkSize, 
  setChunkSize,
  chunkOverlap,
  setChunkOverlap,
  topP,
  setTopP,
  maxTokens,
  setMaxTokens
}: SidebarProps) {
  const t = translations[lang];
  const [isCustom, setIsCustom] = useState(false);
  const [isEmbedCustom, setIsEmbedCustom] = useState(false);
  const [showApi, setShowApi] = useState(false);
  const [activePreset, setActivePreset] = useState<'strict' | 'balanced' | 'creative' | null>(null);

  const [showAdvanced, setShowAdvanced] = useState(false);
  
  // Section toggle states
  const [openSection, setOpenSection] = useState<string | null>('reasoning');
  const [showReasoningKey, setShowReasoningKey] = useState(false);
  const [showReasoningEndpoint, setShowReasoningEndpoint] = useState(false);
  const [showEmbeddingKey, setShowEmbeddingKey] = useState(false);
  const [showEmbeddingEndpoint, setShowEmbeddingEndpoint] = useState(false);
  const [isTesting, setIsTesting] = useState<string | null>(null);
  const [showLogs, setShowLogs] = useState(false);
  const [localLogs, setLocalLogs] = useState<string[]>([]);

  useEffect(() => {
    const timer = setInterval(() => {
      setLocalLogs([...systemLogs]);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const toggleSection = (section: string) => {
    setOpenSection(openSection === section ? null : section);
  };

  const testConnection = async (type: 'reasoning' | 'embedding') => {
    const isReasoning = type === 'reasoning';
    const key = isReasoning ? apiKey : embedApiKey;
    const endpoint = isReasoning ? apiEndpoint : embedApiEndpoint;
    
    // Import addLog dynamically or from lib/gemini
    const addLog = (msg: string, logType: 'info' | 'warn' | 'error' = 'info') => {
      systemLogs.push(`[${new Date().toLocaleTimeString()}] [TEST] ${msg}`);
      if (systemLogs.length > 50) systemLogs.shift();
    };

    if (!key) {
      addLog(`测试连接失败: 缺少 API Key`, 'error');
      alert(t.connection_failed + " (Missing API Key)");
      return;
    }

    setIsTesting(type);
    try {
      let testUrl = endpoint?.trim();
      if (!testUrl) {
        testUrl = isReasoning ? 'https://generativelanguage.googleapis.com' : 'https://generativelanguage.googleapis.com';
      }
      testUrl = testUrl.replace(/\/$/, '');
      
      const isGoogle = testUrl.toLowerCase().includes("googleapis.com");
      const hasV1 = /\/v1\/?$/.test(testUrl) || testUrl.toLowerCase().includes("/v1/");
      
      const isCustomProvider = testUrl.includes("api") || 
                               testUrl.includes("localhost") || 
                               testUrl.includes("127.0.0.1") ||
                               /^(https?:\/\/)?(\d+\.){3}\d+/.test(testUrl);

      if (!isGoogle && !hasV1 && isCustomProvider) {
        testUrl += "/v1";
      }

      addLog(`正在连接测试: ${testUrl}`);
      
      if (window.location.protocol === 'https:' && testUrl.startsWith('http:')) {
        addLog(`警告: 检测到 Mixed Content 风险。浏览器可能拦截 HTTP 请求。`, 'warn');
      }

      try {
        const timeoutController = new AbortController();
        const timeoutId = setTimeout(() => timeoutController.abort(), 10000);

        const res = await fetch(`${testUrl}/models`, {
          headers: { 'Authorization': `Bearer ${key}` },
          signal: timeoutController.signal
        });
        
        clearTimeout(timeoutId);

        if (res.ok) {
          addLog(`连接成功! HTTP ${res.status}`);
          alert(`${t.connection_success} (HTTP ${res.status})`);
        } else if (res.status === 404 || res.status === 405) {
          addLog(`连接已建立，但 ${testUrl}/models 路径不存在 (HTTP ${res.status})。这在 LM Studio 中是正常的。`, 'info');
          alert(`${t.connection_success} (Endpoint active, returned ${res.status})`);
        } else {
          addLog(`连接握手失败! HTTP ${res.status}`, 'error');
          alert(`${t.connection_failed} (Status: ${res.status})`);
        }
      } catch (e: any) {
        if (e.name === 'AbortError') {
          addLog(`连接超时（10秒）。目标地址可能不可达或防火墙拦截。`, 'error');
        } else {
          addLog(`连接捕获到错误: ${e.message}`, 'error');
        }
        alert(`${t.connection_failed}: ${e.message}`);
      }
    } finally {
      setIsTesting(null);
    }
  };

  const applyPreset = (mode: 'strict' | 'balanced' | 'creative') => {
    setActivePreset(mode);
    setShowAdvanced(false); // Focus on preset settings
    switch (mode) {
      case 'strict':
        setTemperature(0.0);
        setTopP(0.1);
        setChunkSize(300);
        setChunkOverlap(30);
        setMaxTokens(1024);
        break;
      case 'balanced':
        setTemperature(0.4);
        setTopP(0.9);
        setChunkSize(500);
        setChunkOverlap(50);
        setMaxTokens(2048);
        break;
      case 'creative':
        setTemperature(0.8);
        setTopP(1.0);
        setChunkSize(800);
        setChunkOverlap(80);
        setMaxTokens(4096);
        break;
    }
  };

  const addCurrentToPresets = () => {
    if (!model.trim()) return;
    if (!models.includes(model)) {
      setModels([...models, model]);
    }
    setIsCustom(false);
  };

  const addEmbedCurrentToPresets = () => {
    if (!embeddingModel.trim()) return;
    if (!embedModels.includes(embeddingModel)) {
      setEmbedModels([...embedModels, embeddingModel]);
    }
    setIsEmbedCustom(false);
  };

  const removeCurrentModel = () => {
    if (models.length <= 1) return;
    const newModels = models.filter(m => m !== model);
    setModels(newModels);
    setModel(newModels[0]);
  };

  const removeCurrentEmbedModel = () => {
    if (embedModels.length <= 1) return;
    const newModels = embedModels.filter(m => m !== embeddingModel);
    setEmbedModels(newModels);
    setEmbeddingModel(newModels[0]);
  };

  const copyLogs = () => {
    navigator.clipboard.writeText(localLogs.join('\n'));
    alert(t.logs_copied);
  };

  return (
    <aside className="w-72 bg-brand-element border-r border-brand-border flex flex-col p-5 gap-7 overflow-y-auto shrink-0 shadow-2xl">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 bg-blue-600 rounded flex items-center justify-center font-bold text-white shrink-0 shadow-lg shadow-blue-900/20 text-xs tracking-tighter">AR</div>
        <div className="min-w-0">
          <h1 className="text-xs font-bold tracking-tight uppercase text-white truncate">AutoRAG Console</h1>
          <p className="text-[9px] text-gray-500 font-mono truncate leading-tight mt-0.5">{t.subtitle}</p>
        </div>
      </div>

      <div className="space-y-6 flex-1">
        {/* Language Selection */}
        <section>
          <div className="flex bg-brand-sub p-1 rounded-md border border-brand-border">
            <button 
              onClick={() => setLang('zh')}
              className={cn(
                "flex-1 py-1 rounded text-[9px] font-bold transition-all uppercase tracking-tight",
                lang === 'zh' ? "bg-brand-border text-white" : "text-gray-500 hover:text-gray-300"
              )}
            >
              ZH-CN
            </button>
            <button 
              onClick={() => setLang('en')}
              className={cn(
                "flex-1 py-1 rounded text-[9px] font-bold transition-all uppercase tracking-tight",
                lang === 'en' ? "bg-brand-border text-white" : "text-gray-500 hover:text-gray-300"
              )}
            >
              EN-US
            </button>
          </div>
        </section>

        {/* Reasoning Model Section */}
        <section className="border-b border-brand-border/30 pb-4">
          <button 
            onClick={() => toggleSection('reasoning')}
            className="w-full flex items-center justify-between group py-1"
          >
            <div className="flex items-center gap-2">
              <Cpu className={cn("w-3.5 h-3.5", openSection === 'reasoning' ? "text-blue-400" : "text-gray-500")} />
              <span className={cn("text-[10px] font-bold uppercase tracking-widest", openSection === 'reasoning' ? "text-white" : "text-gray-500 group-hover:text-gray-300")}>
                {t.reasoning_section}
              </span>
            </div>
            <ChevronRight className={cn("w-3 h-3 text-gray-500 transition-transform", openSection === 'reasoning' && "rotate-90")} />
          </button>

          <AnimatePresence>
            {openSection === 'reasoning' && (
              <motion.div 
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden space-y-3 mt-3 px-0.5"
              >
                <div className="flex justify-between items-center mb-1">
                  <span className="text-[9px] text-gray-400 font-medium">{t.reasoning_model}</span>
                  <div className="flex items-center gap-3">
                    {!isCustom && models.length > 1 && (
                      <button 
                        onClick={removeCurrentModel}
                        className="text-gray-600 hover:text-red-400 transition-colors"
                        title="Remove from presets"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    )}
                    <button 
                      onClick={() => setIsCustom(!isCustom)}
                      className="text-[9px] text-blue-400 hover:underline uppercase font-mono"
                    >
                      {isCustom ? t.presets : t.custom}
                    </button>
                  </div>
                </div>
                
                {isCustom ? (
                  <div className="flex gap-2">
                    <input 
                      type="text"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="Model ID"
                      className="flex-1 bg-brand-sub border border-brand-border rounded px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500 transition-all font-mono"
                    />
                    <button 
                      onClick={addCurrentToPresets}
                      className="bg-brand-sub border border-brand-border rounded px-2 hover:bg-brand-border text-blue-400 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <select 
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="w-full bg-brand-sub border border-brand-border rounded px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500 transition-all font-mono"
                  >
                    {models.map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                )}

                <div className="space-y-2 pt-1">
                  <div className="relative">
                    <input 
                      type={showReasoningKey ? "text" : "password"}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder={t.apikey_placeholder}
                      className="w-full bg-brand-sub/50 border border-brand-border/50 rounded px-3 py-2 text-[10px] text-white focus:ring-1 focus:ring-blue-500/50 outline-none transition-all font-mono pr-8"
                    />
                    <button 
                      onClick={() => setShowReasoningKey(!showReasoningKey)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                    >
                      {showReasoningKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                  </div>
                  <div className="relative">
                    <input 
                      type={showReasoningEndpoint ? "text" : "password"}
                      value={apiEndpoint}
                      onChange={(e) => setApiEndpoint(e.target.value)}
                      placeholder={t.endpoint_placeholder}
                      className="w-full bg-brand-sub/50 border border-brand-border/50 rounded px-3 py-2 text-[10px] text-white focus:ring-1 focus:ring-blue-500/50 outline-none transition-all font-mono pr-8"
                    />
                    <button 
                      onClick={() => setShowReasoningEndpoint(!showReasoningEndpoint)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                    >
                      {showReasoningEndpoint ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                  </div>
                  <button 
                    onClick={() => testConnection('reasoning')}
                    disabled={isTesting === 'reasoning'}
                    className="w-full py-1.5 mt-1 border border-blue-500/30 bg-blue-600/10 rounded text-[9px] font-bold text-blue-400 uppercase tracking-widest hover:bg-blue-600/20 transition-all disabled:opacity-50"
                  >
                    {isTesting === 'reasoning' ? t.testing : t.test_connection}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Embedding Model Section */}
        <section className="border-b border-brand-border/30 pb-4">
          <button 
            onClick={() => toggleSection('embedding')}
            className="w-full flex items-center justify-between group py-1"
          >
            <div className="flex items-center gap-2">
              <Database className={cn("w-3.5 h-3.5", openSection === 'embedding' ? "text-green-400" : "text-gray-500")} />
              <span className={cn("text-[10px] font-bold uppercase tracking-widest", openSection === 'embedding' ? "text-white" : "text-gray-500 group-hover:text-gray-300")}>
                {t.embedding_section}
              </span>
            </div>
            <ChevronRight className={cn("w-3 h-3 text-gray-500 transition-transform", openSection === 'embedding' && "rotate-90")} />
          </button>

          <AnimatePresence>
            {openSection === 'embedding' && (
              <motion.div 
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden space-y-3 mt-3 px-0.5"
              >
                <div className="flex justify-between items-center mb-1">
                  <span className="text-[9px] text-gray-400 font-medium">{t.vector_embedding}</span>
                  <div className="flex items-center gap-3">
                    {!isEmbedCustom && embedModels.length > 1 && (
                      <button 
                        onClick={removeCurrentEmbedModel}
                        className="text-gray-600 hover:text-red-400 transition-colors"
                        title="Remove from presets"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    )}
                    <button 
                      onClick={() => setIsEmbedCustom(!isEmbedCustom)}
                      className="text-[9px] text-green-400 hover:underline uppercase font-mono"
                    >
                      {isEmbedCustom ? t.presets : t.custom}
                    </button>
                  </div>
                </div>

                {isEmbedCustom ? (
                  <div className="flex gap-2">
                    <input 
                      type="text"
                      value={embeddingModel}
                      onChange={(e) => setEmbeddingModel(e.target.value)}
                      placeholder="Embedding Model ID"
                      className="flex-1 bg-brand-sub border border-brand-border rounded px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-green-500/50 transition-all font-mono"
                    />
                    <button 
                      onClick={addEmbedCurrentToPresets}
                      className="bg-brand-sub border border-brand-border rounded px-2 hover:bg-brand-border text-green-400 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <select 
                    value={embeddingModel}
                    onChange={(e) => setEmbeddingModel(e.target.value)}
                    className="w-full bg-brand-sub border border-brand-border rounded px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-green-500/50 transition-all font-mono"
                  >
                    {embedModels.map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                )}
                
                <div className="space-y-2 pt-1">
                  <div className="relative">
                    <input 
                      type={showEmbeddingKey ? "text" : "password"}
                      value={embedApiKey}
                      onChange={(e) => setEmbedApiKey(e.target.value)}
                      placeholder={t.apikey_placeholder}
                      className="w-full bg-brand-sub/50 border border-brand-border/50 rounded px-3 py-2 text-[10px] text-white focus:ring-1 focus:ring-green-500/50 outline-none transition-all font-mono pr-8"
                    />
                    <button 
                      onClick={() => setShowEmbeddingKey(!showEmbeddingKey)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                    >
                      {showEmbeddingKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                  </div>
                  <div className="relative">
                    <input 
                      type={showEmbeddingEndpoint ? "text" : "password"}
                      value={embedApiEndpoint}
                      onChange={(e) => setEmbedApiEndpoint(e.target.value)}
                      placeholder={t.endpoint_placeholder}
                      className="w-full bg-brand-sub/50 border border-brand-border/50 rounded px-3 py-2 text-[10px] text-white focus:ring-1 focus:ring-green-500/50 outline-none transition-all font-mono pr-8"
                    />
                    <button 
                      onClick={() => setShowEmbeddingEndpoint(!showEmbeddingEndpoint)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                    >
                      {showEmbeddingEndpoint ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                  </div>
                  <button 
                    onClick={() => testConnection('embedding')}
                    disabled={isTesting === 'embedding'}
                    className="w-full py-1.5 mt-1 border border-green-500/30 bg-green-600/10 rounded text-[9px] font-bold text-green-400 uppercase tracking-widest hover:bg-green-600/20 transition-all disabled:opacity-50"
                  >
                    {isTesting === 'embedding' ? t.testing : t.test_connection}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Indexing Parameters Section */}
        <section className="border-b border-brand-border/30 pb-4">
          <button 
            onClick={() => toggleSection('indexing')}
            className="w-full flex items-center justify-between group py-1"
          >
            <div className="flex items-center gap-2">
              <Sliders className={cn("w-3.5 h-3.5", openSection === 'indexing' ? "text-purple-400" : "text-gray-500")} />
              <span className={cn("text-[10px] font-bold uppercase tracking-widest", openSection === 'indexing' ? "text-white" : "text-gray-500 group-hover:text-gray-300")}>
                {t.indexing_section}
              </span>
            </div>
            <ChevronRight className={cn("w-3 h-3 text-gray-500 transition-transform", openSection === 'indexing' && "rotate-90")} />
          </button>

          <AnimatePresence>
            {openSection === 'indexing' && (
              <motion.div 
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden space-y-4 mt-3 px-0.5"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[8px] text-gray-500 uppercase font-bold">{t.chunk_size}</span>
                      <div className="group relative">
                        <Info className="w-2 h-2 text-gray-600 cursor-help" />
                        <div className="absolute left-0 bottom-full mb-1 w-40 p-2 bg-brand-sub border border-brand-border rounded text-[8px] text-gray-400 invisible group-hover:visible z-50 shadow-xl leading-relaxed">
                          {t.chunk_size_desc}
                        </div>
                      </div>
                    </div>
                    <input 
                      type="number"
                      value={chunkSize}
                      onChange={(e) => setChunkSize(parseInt(e.target.value) || 0)}
                      className="w-full bg-brand-sub border border-brand-border rounded px-3 py-1.5 text-xs text-white font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[8px] text-gray-500 uppercase font-bold">{t.chunk_overlap}</span>
                      <div className="group relative">
                        <Info className="w-2 h-2 text-gray-600 cursor-help" />
                        <div className="absolute right-0 bottom-full mb-1 w-40 p-2 bg-brand-sub border border-brand-border rounded text-[8px] text-gray-400 invisible group-hover:visible z-50 shadow-xl leading-relaxed">
                          {t.chunk_overlap_desc}
                        </div>
                      </div>
                    </div>
                    <input 
                      type="number"
                      value={chunkOverlap}
                      onChange={(e) => setChunkOverlap(parseInt(e.target.value) || 0)}
                      className="w-full bg-brand-sub border border-brand-border rounded px-3 py-1.5 text-xs text-white font-mono"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2 text-[9px] text-gray-500 bg-brand-sub/30 p-2 rounded border border-brand-border/20">
                  <Sparkles className="w-3 h-3 text-purple-400" />
                  <span>{t.optimal_preset}: 1000 / 200</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Hyperparameters */}
        <section className="space-y-5">
          <div className="flex justify-between items-center">
            <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest flex items-center gap-2">
              <Sliders className="w-3 h-3 text-orange-400" />
              {t.smart_presets}
            </label>
          </div>
          
          {/* Smart Presets Cards */}
          <div className="space-y-2">
            {[
              { id: 'strict', icon: ShieldCheck, label: t.preset_strict, desc: t.preset_strict_desc },
              { id: 'balanced', icon: Scale, label: t.preset_balanced, desc: t.preset_balanced_desc },
              { id: 'creative', icon: Sparkles, label: t.preset_creative, desc: t.preset_creative_desc }
            ].map((p) => (
              <button 
                key={p.id}
                onClick={() => applyPreset(p.id as any)}
                className={cn(
                  "w-full p-2.5 rounded-lg border text-left transition-all group flex items-start gap-3",
                  activePreset === p.id 
                    ? "bg-blue-600/10 border-blue-500 shadow-[0_0_15px_rgba(59,130,246,0.1)]" 
                    : "bg-brand-sub border-brand-border hover:border-gray-500"
                )}
              >
                <div className={cn(
                  "w-7 h-7 rounded flex items-center justify-center shrink-0 border",
                  activePreset === p.id ? "bg-blue-600 text-white border-blue-400" : "bg-brand-border text-gray-400 border-transparent group-hover:text-gray-300"
                )}>
                  <p.icon className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className={cn("text-[10px] font-bold uppercase tracking-tight", activePreset === p.id ? "text-blue-400" : "text-gray-300")}>
                    {p.label}
                  </div>
                  <p className="text-[8px] text-gray-500 leading-tight mt-0.5 line-clamp-2">
                    {p.desc}
                  </p>
                </div>
              </button>
            ))}
          </div>
          
          <div className="space-y-4 pt-2">
            <button 
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="w-full flex items-center justify-between text-[9px] font-bold text-gray-500 uppercase tracking-tighter hover:text-gray-300 transition-colors bg-brand-sub/50 p-2 rounded border border-brand-border/50"
            >
              <span className="flex items-center gap-2">
                <Sliders className="w-2.5 h-2.5" />
                {t.advanced_params}
              </span>
              <ChevronRight className={cn("w-2.5 h-2.5 transition-transform", showAdvanced && "rotate-90")} />
            </button>

            {showAdvanced && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                className="space-y-6 pt-2"
              >
                <div className="px-1">
                  <div className="flex justify-between text-[10px] mb-2 font-medium">
                    <span className="text-gray-400">{t.temperature}</span>
                    <span className="text-blue-400 font-mono">{temperature}</span>
                  </div>
                  <div className="relative h-1 bg-brand-border rounded text-2xl">
                    <div 
                      className="absolute h-full bg-blue-500 rounded transition-all" 
                      style={{ width: `${temperature * 100}%` }}
                    />
                    <input 
                      type="range" 
                      min="0" 
                      max="1" 
                      step="0.01" 
                      value={temperature}
                      onChange={(e) => {
                        setTemperature(parseFloat(e.target.value));
                        setActivePreset(null);
                      }}
                      className="absolute inset-0 w-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="px-1">
                  <div className="flex justify-between text-[10px] mb-2 font-medium">
                    <span className="text-gray-400">{t.top_p}</span>
                    <span className="text-blue-400 font-mono">{topP}</span>
                  </div>
                  <div className="relative h-1 bg-brand-border rounded">
                    <div 
                      className="absolute h-full bg-blue-500 rounded transition-all" 
                      style={{ width: `${topP * 100}%` }}
                    />
                    <input 
                      type="range" 
                      min="0" 
                      max="1" 
                      step="0.05" 
                      value={topP}
                      onChange={(e) => {
                        setTopP(parseFloat(e.target.value));
                        setActivePreset(null);
                      }}
                      className="absolute inset-0 w-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="px-1">
                  <div className="flex justify-between text-[10px] mb-2 font-medium">
                    <span className="text-gray-400">{t.chunk_size}</span>
                    <span className="text-blue-400 font-mono">{chunkSize}</span>
                  </div>
                  <div className="relative h-1 bg-brand-border rounded">
                    <div 
                      className="absolute h-full bg-blue-500 rounded transition-all" 
                      style={{ width: `${(chunkSize / 2000) * 100}%` }}
                    />
                    <input 
                      type="range" 
                      min="100" 
                      max="2000" 
                      step="50" 
                      value={chunkSize}
                      onChange={(e) => {
                        setChunkSize(parseInt(e.target.value));
                        setActivePreset(null);
                      }}
                      className="absolute inset-0 w-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="px-1">
                  <div className="flex justify-between text-[10px] mb-2 font-medium">
                    <span className="text-gray-400">{t.chunk_overlap}</span>
                    <span className="text-blue-400 font-mono">{chunkOverlap}</span>
                  </div>
                  <div className="relative h-1 bg-brand-border rounded">
                    <div 
                      className="absolute h-full bg-blue-500 rounded transition-all" 
                      style={{ width: `${(chunkOverlap / 500) * 100}%` }}
                    />
                    <input 
                      type="range" 
                      min="0" 
                      max="500" 
                      step="10" 
                      value={chunkOverlap}
                      onChange={(e) => {
                        setChunkOverlap(parseInt(e.target.value));
                        setActivePreset(null);
                      }}
                      className="absolute inset-0 w-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="px-1">
                  <div className="flex justify-between text-[10px] mb-2 font-medium">
                    <span className="text-gray-400">{t.max_tokens}</span>
                    <span className="text-blue-400 font-mono">{maxTokens}</span>
                  </div>
                  <div className="relative h-1 bg-brand-border rounded">
                    <div 
                      className="absolute h-full bg-blue-500 rounded transition-all" 
                      style={{ width: `${(maxTokens / 16384) * 100}%` }}
                    />
                    <input 
                      type="range" 
                      min="256" 
                      max="16384" 
                      step="256" 
                      value={maxTokens}
                      onChange={(e) => {
                        setMaxTokens(parseInt(e.target.value));
                        setActivePreset(null);
                      }}
                      className="absolute inset-0 w-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>
              </motion.div>
            )}
          </div>
        </section>
      </div>

      <div className="mt-auto pt-4 border-t border-brand-border space-y-4">
        <button 
          onClick={() => setShowLogs(!showLogs)}
          className={cn(
            "w-full flex items-center justify-between p-2 rounded border transition-all text-[9px] font-bold uppercase tracking-widest",
            showLogs ? "bg-brand-border text-white border-blue-500" : "bg-brand-sub/30 text-gray-500 border-brand-border/20 hover:border-gray-500"
          )}
        >
          <div className="flex items-center gap-2">
            <Terminal className="w-3 h-3" />
            <span>{t.terminal_log}</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse"></div>
          </div>
        </button>

        {showLogs && (
          <motion.div 
            initial={{ height: 0 }}
            animate={{ height: 180 }}
            className="bg-black/40 rounded border border-brand-border flex flex-col font-mono overflow-hidden"
          >
            <div className="flex items-center justify-between bg-brand-sub px-2 py-1 border-b border-brand-border">
              <span className="text-[8px] text-gray-500">SYSTEM DEBUG CONSOLE</span>
              <div className="flex gap-2">
                <button onClick={copyLogs} className="text-gray-500 hover:text-white transition-colors">
                  <Copy className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1 scrollbar-thin scrollbar-thumb-brand-border">
              {localLogs.length === 0 ? (
                <div className="text-[9px] text-gray-700 italic">No logs yet... Try starting a conversation.</div>
              ) : (
                localLogs.map((log, i) => (
                  <div key={i} className={cn(
                    "text-[8px] break-all leading-tight border-l-2 pl-2",
                    log.includes('Failed') || log.includes('失败') || log.includes('ERROR') ? "text-red-400 border-red-500" : 
                    log.includes('警告') || log.includes('warn') ? "text-orange-300 border-orange-500" : "text-gray-400 border-blue-500/30"
                  )}>
                    {log}
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}

        <div className="flex items-center gap-2 text-[10px] font-medium text-gray-400">
          <div className="w-1.5 h-1.5 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]"></div>
          <span>{t.system_engine_ready}</span>
        </div>
      </div>
    </aside>
  );
}

