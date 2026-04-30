import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  FileIcon, 
  Upload, 
  MoreVertical, 
  CheckCircle2, 
  ExternalLink,
  Table as TableIcon,
  Cpu,
  FileSearch,
  AlertCircle,
  Layers,
  Trash2,
  BrainCircuit,
  Zap,
  Loader2,
  Image as ImageIcon,
  Network,
  XCircle
} from 'lucide-react';
import { FileSource, Language, VectorChunk } from '../types';
import { determineStrategy, analyzeRequirements, checkModelSupport } from '../lib/mockEngine';
import { cn } from '../lib/utils';
import { translations } from '../lib/i18n';
import { analyzeDiagram, analyzeVision, embedText, semanticSplit } from '../lib/gemini';
import JSZip from 'jszip';
import { createWorker } from 'tesseract.js';

// Advanced Helper: Extract Spatial and Connector logic for Diagram Reconstruction
const parseSlideDetailed = (xmlStr: string) => {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlStr, "text/xml");
  const shapes: any[] = [];
  const connectors: any[] = [];
  const tableData: string[] = [];

  // 1. Extract Physical shapes (boxes, circles, etc.)
  const shapeNodes = xmlDoc.getElementsByTagName("p:sp");
  for (let i = 0; i < shapeNodes.length; i++) {
    const sp = shapeNodes[i];
    const id = sp.getElementsByTagName("p:nvSpPr")[0]?.getElementsByTagName("p:cNvPr")[0]?.getAttribute("id");
    const name = sp.getElementsByTagName("p:nvSpPr")[0]?.getElementsByTagName("p:cNvPr")[0]?.getAttribute("name");
    
    // Coords & size (xfrm)
    const xfrm = sp.getElementsByTagName("a:xfrm")[0];
    const off = xfrm?.getElementsByTagName("a:off")[0];
    const ext = xfrm?.getElementsByTagName("a:ext")[0];
    
    // Text content
    const paragraphs = sp.getElementsByTagName("a:p");
    let text = "";
    for (let j = 0; j < paragraphs.length; j++) {
      const ts = paragraphs[j].getElementsByTagName("a:t");
      for (let k = 0; k < ts.length; k++) text += ts[k].textContent || "";
      if (j < paragraphs.length - 1) text += "\n";
    }

    if (text.trim() || name) {
      shapes.push({
        id,
        name,
        text: text.trim(),
        type: name?.toLowerCase().includes("connector") ? "connector" : "shape",
        pos: { x: parseInt(off?.getAttribute("x") || "0"), y: parseInt(off?.getAttribute("y") || "0") },
        size: { cx: parseInt(ext?.getAttribute("cx") || "0"), cy: parseInt(ext?.getAttribute("cy") || "0") }
      });
    }
  }

  // 2. Extract Connectors (the arrows between shapes)
  const connNodes = xmlDoc.getElementsByTagName("p:cxnSp");
  for (let i = 0; i < connNodes.length; i++) {
    const conn = connNodes[i];
    const connPr = conn.getElementsByTagName("p:nvCxnSpPr")[0]?.getElementsByTagName("p:cNvCxnPr")[0];
    const stRef = connPr?.getElementsByTagName("a:stCxn")[0]?.getAttribute("id");
    const endRef = connPr?.getElementsByTagName("a:endCxn")[0]?.getAttribute("id");
    if (stRef && endRef) {
      connectors.push({ from: stRef, to: endRef });
    }
  }

  // 3. Extract Tables
  const rows = xmlDoc.getElementsByTagName("a:tr");
  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i].getElementsByTagName("a:tc");
    let rowTxt = "| ";
    for (let j = 0; j < cells.length; j++) {
      const ts = cells[j].getElementsByTagName("a:t");
      let cellTxt = "";
      for (let k = 0; k < ts.length; k++) cellTxt += ts[k].textContent || "";
      rowTxt += cellTxt.trim() + " | ";
    }
    tableData.push(rowTxt);
  }

  return { shapes, connectors, tables: tableData };
};

// Magic Number Detection for Robustness
const checkFileHeader = async (file: File): Promise<string | null> => {
  try {
    const buffer = await file.slice(0, 4).arrayBuffer();
    const header = new Uint8Array(buffer);
    const hex = Array.from(header).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    
    // ZIP based (pptx, docx, xlsx)
    if (hex === "504B0304") return "zip";
    // PDF
    if (hex.startsWith("25504446")) return "pdf";
    // Image formats
    if (hex.startsWith("89504E47")) return "png";
    if (hex.startsWith("FFD8FF")) return "jpeg";
    if (hex.startsWith("424D")) return "bmp";
    if (hex.startsWith("52494646")) return "webp"; // Actually RIFF, check for WEBP later
    
    return "unknown";
  } catch (e) {
    return null;
  }
};

// --- PARSING ENGINE COMPLETE ---

interface FileParserProps {
  lang: Language;
  files: FileSource[];
  setFiles: (files: FileSource[] | ((prev: FileSource[]) => FileSource[])) => void;
  activeModel: string;
  embeddingModel: string;
  apiKey: string;
  apiEndpoint?: string;
  embedApiKey: string;
  embedApiEndpoint?: string;
  chunkSize: number;
  chunkOverlap: number;
  onExtracted: (knowledge: VectorChunk[]) => void;
  onClear: () => void;
}

export function FileParser({ 
  lang, files, setFiles, 
  activeModel, embeddingModel, 
  apiKey, apiEndpoint, 
  embedApiKey, embedApiEndpoint,
  chunkSize, chunkOverlap, onExtracted, onClear 
}: FileParserProps) {
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const t = translations[lang];

  // Re-analyze placeholder (optional for now as server handles initial analysis)
  useEffect(() => {
    // In a real app, you might re-validate server constraints here
  }, [activeModel]);

  const [selectedLogs, setSelectedLogs] = useState<{ name: string, logs: string[] } | null>(null);

  const handleFileUpload = async (e: React.DragEvent | React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    setIsDragging(false);

    let file: File | null = null;
    const target = e.target as any;
    if (target && target.files) {
      file = target.files[0];
    } else if ('dataTransfer' in e && e.dataTransfer.files) {
      file = e.dataTransfer.files[0];
    }

    if (!file) return;

    // Reset input value so the same file can be uploaded again if deleted
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    const fileId = Math.random().toString(36).substring(7);
    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    
    const initialFile: FileSource = {
      id: fileId,
      name: file.name,
      type: extension,
      size: file.size,
      strategy: determineStrategy(file.name),
      status: 'analyzing',
    };

    setFiles(prev => [...prev, initialFile]);

    // STAGE 0: Robust Type Validation (Double-Check Extension via Magic Number)
    const magicType = await checkFileHeader(file);
    const isZip = magicType === 'zip';
    const isImage = ['png', 'jpeg', 'bmp', 'webp'].includes(magicType || '');
    
    // Safety check: extension vs magic number
    if (extension === 'pptx' && !isZip) {
      setFiles(prev => prev.map(f => f.id === fileId ? {
        ...f,
        status: 'error' as any,
        extractionTrace: [`[BLOCK] Integrity Fail: .pptx extension set but file is not a valid ZIP structure.`]
      } : f));
      return;
    }

    // Check for supported types
    const supportedTypes = ['pptx', 'txt', 'md', 'json', 'csv', 'png', 'jpg', 'jpeg', 'webp', 'bmp'];
    const imageTypes = ['png', 'jpg', 'jpeg', 'webp', 'bmp'];
    
    if (!supportedTypes.includes(extension)) {
      setFiles(prev => prev.map(f => f.id === fileId ? {
        ...f,
        status: 'error' as any,
        extractionTrace: [`[BLOCK] ${t.unsupported_file}: .${extension}`],
        strategy: 'Unsupported'
      } : f));
      return;
    }

    if (!embeddingModel) {
      setFiles(prev => prev.map(f => f.id === fileId ? {
        ...f,
        status: 'error' as any,
        extractionTrace: [`[BLOCK] ${t.embedding_model} ${t.missing_config}.`]
      } : f));
      return;
    }

    // PRE-CHECK: Capability Validation
    const { caps: requiredCaps } = analyzeRequirements(file.name);
    const missing = checkModelSupport(activeModel, requiredCaps);

    if (missing.length > 0) {
      setFiles(prev => prev.map(f => f.id === fileId ? {
        ...f,
        status: 'model_missing',
        requiredCapabilities: requiredCaps,
        missingModels: missing,
        extractionTrace: [`[BLOCK] Current model (${activeModel}) lacks required capabilities: ${missing.join(', ')}`]
      } : f));
      return; // Stop processing if model is insufficient
    }

    // STAGE: Local Analysis + Targeted Sync (Ultimate Firewall Bypass)
    const trace: string[] = [];
    const updateTrace = (msg: string) => {
      trace.push(msg);
      setFiles(prev => prev.map(f => f.id === fileId ? { ...f, extractionTrace: [...trace] } : f));
    };

    // Helper for parallel execution with limit
    const pMap = async <T, R>(items: T[], fn: (item: T, index: number) => Promise<R>, limit: number) => {
      const results: Promise<R>[] = [];
      const executing: Promise<void>[] = [];
      for (const [i, item] of items.entries()) {
        const p = Promise.resolve().then(() => fn(item, i));
        results.push(p);
        if (limit <= items.length) {
          const e: any = p.then(() => {
            executing.splice(executing.indexOf(e), 1);
          });
          executing.push(e);
          if (executing.length >= limit) {
            await Promise.race(executing);
          }
        }
      }
      return Promise.all(results);
    };

    try {
      updateTrace(`[LOCAL] Initiating specialized parsing engine...`);
      updateTrace(`[DEBUG] Target Logic: Client-Side PPTX v3.5 (Optimized Parallel)`);
      
      let extractedTexts: string[] = [];
      if (file.name.toLowerCase().endsWith('.pptx')) {
        updateTrace(`[STAGE 1/2] Structured Extraction (PPTX)`);
        updateTrace(`[LOCAL] Reading slide deck archive...`);
        const zip = await JSZip.loadAsync(file);
        const slideFiles = Object.keys(zip.files).filter(path => path.startsWith('ppt/slides/slide') && path.endsWith('.xml'));
        slideFiles.sort((a, b) => parseInt(a.match(/\d+/)?.[0] || '0') - parseInt(b.match(/\d+/)?.[0] || '0'));

        updateTrace(`[LOCAL] Identified ${slideFiles.length} slides. Starting streaming analysis...`);

        let currentIdx = 0;
        let totalPPTChunks = 0;
        for (const slidePath of slideFiles) {
          const slideNum = slidePath.match(/\d+/)?.[0];
          currentIdx++;
          updateTrace(`[REASONING] slide ${currentIdx}/${slideFiles.length}...`);
          
          const content = await zip.files[slidePath].async('string');
          const struct = parseSlideDetailed(content);
          const slideRawText = struct.shapes.map(s => s.text).filter(t => t.length > 5).join('\n');
          const slideTables = struct.tables.join('\n');
          let slideFinalSummary = "";

          if (struct.shapes.length > 0 || struct.connectors.length > 0 || struct.tables.length > 0) {
            try {
              const logicText = await analyzeDiagram(struct, activeModel, apiKey, apiEndpoint);
              if (logicText) {
                slideFinalSummary = `【幻灯片 ${slideNum} 逻辑分析】\n${logicText}\n`;
              }
            } catch (e: any) {
              updateTrace(`[WARN] slide ${currentIdx} logic analysis failed.`);
            }
          }

          // Image analysis
          const relsPath = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
          if (zip.file(relsPath)) {
            const relsXml = await zip.file(relsPath)!.async('string');
            const relsDoc = new DOMParser().parseFromString(relsXml, 'text/xml');
            const relNodes = relsDoc.getElementsByTagName('Relationship');
            for (let r = 0; r < relNodes.length; r++) {
              const target = relNodes[r].getAttribute('Target');
              if (target && target.includes('/media/')) {
                const actualPath = target.startsWith('..') ? `ppt/${target.substring(3)}` : `ppt/slides/${target}`;
                const imageFile = zip.file(actualPath);
                if (imageFile) {
                  const ext = actualPath.split('.').pop()?.toLowerCase();
                  if (ext && ['png', 'jpg', 'jpeg'].includes(ext)) {
                    try {
                      const imgData = await imageFile.async('base64');
                      const base64Image = `data:image/${ext === 'png' ? 'png' : 'jpeg'};base64,${imgData}`;
                      const visionText = await analyzeVision(base64Image, activeModel, slideFinalSummary || slideRawText, apiKey, apiEndpoint);
                      if (visionText) slideFinalSummary += `\n【视觉分析】\n${visionText}`;
                    } catch (e) {}
                  }
                }
              }
            }
          }

          const slideFullText = `${slideFinalSummary}\n\n[Slide ${slideNum} Raw]:\n${slideRawText}\n${slideTables}`.trim();
          
          if (slideFullText.length > 10) {
            const slideChunks = semanticSplit(slideFullText, chunkSize, chunkOverlap);
            for (let i = 0; i < slideChunks.length; i++) {
              try {
                const embedding = await embedText(slideChunks[i], embeddingModel, embedApiKey, embedApiEndpoint);
                const chunkObj: VectorChunk = {
                  id: `${fileId}-s${slideNum}-v${i}`,
                  content: slideChunks[i],
                  embedding,
                  fileName: file.name,
                  fileId,
                  metadata: { index: currentIdx, total: slideFiles.length }
                };
                onExtracted([chunkObj]);
                totalPPTChunks++;
              } catch (e) {}
            }
          }

          setFiles(prev => prev.map(f => f.id === fileId ? { ...f, progress: Math.floor((currentIdx / slideFiles.length) * 100), atomicRequirementsCount: totalPPTChunks } : f));
        }

        extractedTexts = []; 
        // 这一步关键：因为 PPT 已经流式解析完了，我们需要补偿原子需求数量
        setFiles(prev => prev.map(f => f.id === fileId ? {
          ...f,
          status: 'completed',
          atomicRequirementsCount: totalPPTChunks
        } : f));
        return; // 跳过后续的通用 RAG 流程，因为 PPT 已经处理过了
      } else if (imageTypes.includes(extension)) {
        updateTrace(`[STAGE 1/2] Visual Perception (OCR)`);
        updateTrace(`[AI-OCR] Processing Image (Model: ${activeModel}) - ${file.name}`);
        
        const reader = new FileReader();
        const base64Image = await new Promise<string>((resolve) => {
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(file);
        });

        try {
          let ocrPrompt = "Perform high-precision OCR. Extract all visible text.";
          if (file.name.toLowerCase().includes('table') || file.name.toLowerCase().includes('sheet')) {
            ocrPrompt = "Extract tabular data from this image. Output as a Markdown table. Maintain column integrity.";
          } else if (file.name.toLowerCase().includes('chart') || file.name.toLowerCase().includes('diagram')) {
            ocrPrompt = "Analyze this diagram or chart. Describe the logical flow, entities, and data points shown.";
          }
          
          const ocrText = await analyzeVision(base64Image, activeModel, ocrPrompt, apiKey, apiEndpoint);
          if (ocrText) {
            updateTrace(`[SUCCESS] Dynamic OCR completed successfully.`);
            extractedTexts = [ocrText];
          } else {
            throw new Error("OCR returned empty text");
          }
        } catch (e: any) {
          updateTrace(`[ERROR] AI OCR failed: ${e.message}`);
          throw e;
        }
      } else {
        extractedTexts = [(await file.text())];
      }

      updateTrace(`[INDEX] Extraction done: ${extractedTexts.length} segments identified.`);

      // STAGE 2: RAG Vectorization (Knowledge Synthesis)
      updateTrace(`[STAGE 2/2] Knowledge Synthesis (RAG)`);
      const fullText = extractedTexts.join('\n\n');
      const semanticChunks = semanticSplit(fullText, chunkSize, chunkOverlap);
      updateTrace(`[RAG] Segmented content into ${semanticChunks.length} chunks.`);
      updateTrace(`[AI-EMBED] Starting vector synchronization via ${embeddingModel}...`);

      const chunkResults = await pMap(semanticChunks, async (chunkContent, i) => {
        try {
          updateTrace(`[NETWORK] Embedding Vector [${i + 1}/${semanticChunks.length}] via ${embeddingModel}...`);
          const embedding = await embedText(chunkContent, embeddingModel, embedApiKey, embedApiEndpoint);
          return {
            id: `${fileId}-v-${i}`,
            content: chunkContent,
            embedding,
            fileName: file.name,
            fileId: fileId,
            metadata: {
              index: i,
              total: semanticChunks.length
            }
          } as VectorChunk;
        } catch (e: any) {
          // Log more of the error message to help user diagnose LM Studio issues (v1 vs vl etc)
          const fullMsg = e.message || "Unknown error";
          const displayMsg = fullMsg.length > 150 ? fullMsg.substring(0, 150) + "..." : fullMsg;
          updateTrace(`[WARN] Chunk ${i + 1} failed: ${displayMsg}`);
          return null;
        }
      }, 2); // Lower limit for embedding stability (1 or 2 is safest for local)

      const chunks = chunkResults.filter((c): c is any => c !== null);

      if (chunks.length === 0 && semanticChunks.length > 0) {
        throw new Error("Critical: Failed to generate vectors. Verify API Configuration.");
      }

      updateTrace(`[SUCCESS] "${file.name}" indexing complete: ${chunks.length} total vectors.`);
      onExtracted(chunks);

      setFiles(prev => prev.map(f => f.id === fileId ? {
        ...f,
        requiredCapabilities: ['XML Structure', 'Vector RAG', 'Private-Tier'],
        extractionTrace: [...trace, `[SUCCESS] ${chunks.length} chunks synchronized with local vector store.`],
        status: 'completed',
        atomicRequirementsCount: chunks.length
      } : f));

    } catch (err: any) {
      setFiles(prev => prev.map(f => f.id === fileId ? {
        ...f,
        status: 'error' as any,
        extractionTrace: [
          `[FATAL] Local Processing Defect: ${err.message}`,
          `[ADVICE] This error is local to your machine. Check if the file is corrupted or overly large.`
        ]
      } : f));
    }
  };

  return (
    <div className="flex flex-col h-full space-y-6">
      {/* Drop Zone */}
      <section 
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleFileUpload}
        className={cn(
          "relative h-44 border-2 border-dashed rounded-xl flex flex-col items-center justify-center transition-all group overflow-hidden cursor-pointer shrink-0",
          isDragging ? "border-blue-500 bg-blue-600/5" : "border-brand-border hover:border-blue-900/50 hover:bg-brand-element/50"
        )}
        onClick={() => fileInputRef.current?.click()}
      >
        <input 
          ref={fileInputRef}
          type="file" 
          className="hidden" 
          onChange={handleFileUpload} 
        />
        
        <div className="absolute inset-0 pointer-events-none opacity-[0.03] overflow-hidden">
          <div className="grid grid-cols-6 gap-4 rotate-12 scale-150">
            {Array.from({ length: 24 }).map((_, i) => (
              <FileIcon key={i} className="w-12 h-12" />
            ))}
          </div>
        </div>

        <div className="relative flex flex-col items-center gap-4">
          <div className="w-12 h-12 bg-brand-sub border border-brand-border rounded-full flex items-center justify-center group-hover:scale-110 group-hover:border-blue-500/50 transition-all shadow-inner">
            <Upload className={cn("w-5 h-5 transition-colors", isDragging ? "text-blue-500" : "text-gray-500 group-hover:text-blue-400")} />
          </div>
          <div className="text-center">
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-300 group-hover:text-white transition-colors">
              {t.drop_files}
            </p>
            <div className="flex items-center justify-center gap-2 mt-2">
              <Zap className="w-3 h-3 text-orange-400" />
              <p className="text-[8px] font-mono text-gray-500 uppercase tracking-tighter">
                DBC / XLSX / QEAX / PDF / DOCX / PPTX
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Database Registry */}
      <section className="flex-1 min-h-0 flex flex-col space-y-4">
        <div className="flex items-center justify-between px-1 shrink-0">
          <div className="flex items-center gap-2 shrink-0">
            <Layers className="w-4 h-4 text-blue-400" />
            <h2 className="text-[10px] font-bold text-gray-500 uppercase tracking-[0.2em] whitespace-nowrap">{t.processing_station}</h2>
          </div>
          <div className="flex items-center gap-4 min-w-0">
            <button 
              onClick={onClear}
              className="text-[9px] text-gray-500 hover:text-red-400 transition-colors uppercase font-bold tracking-widest border border-brand-border px-2 py-1 rounded whitespace-nowrap shrink-0"
            >
              {t.clear_all}
            </button>
            <div className="hidden md:flex items-center gap-4 text-[8px] font-mono text-gray-500 overflow-hidden">
              <div className="flex items-center gap-1.5 grayscale opacity-70 whitespace-nowrap">
                <div className="w-1.5 h-1.5 rounded-full bg-orange-400" />
                <span>{t.legend_dbc}</span>
              </div>
              <div className="flex items-center gap-1.5 grayscale opacity-70 whitespace-nowrap">
                <div className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
                <span>{t.legend_models}</span>
              </div>
              <div className="flex items-center gap-1.5 grayscale opacity-70 whitespace-nowrap">
                <div className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                <span>{t.legend_spec}</span>
              </div>
              <div className="flex items-center gap-1.5 grayscale opacity-70 whitespace-nowrap">
                <div className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                <span>{t.legend_req}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 bg-brand-element border border-brand-border rounded-xl overflow-hidden shadow-2xl flex flex-col">
          <div className="overflow-y-auto flex-1 scrollbar-thin">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-brand-element z-10">
                <tr className="border-b border-brand-border bg-brand-sub/30">
                  <th className="px-5 py-3 text-[9px] font-bold text-gray-500 uppercase tracking-widest">{t.file_name}</th>
                  <th className="px-5 py-3 text-[9px] font-bold text-gray-500 uppercase tracking-widest">{t.routing_strategy}</th>
                  <th className="px-5 py-3 text-[9px] font-bold text-gray-500 uppercase tracking-widest text-center">{t.atomic_reqs}</th>
                  <th className="px-5 py-3 text-[9px] font-bold text-gray-500 uppercase tracking-widest text-right">{t.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-border/50">
                {files.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-20 text-center">
                      <div className="flex flex-col items-center gap-3 opacity-30">
                        <FileSearch className="w-10 h-10 text-gray-600" />
                        <p className="text-[10px] font-mono uppercase tracking-widest">{t.files_ready} [0]</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  files.map((file) => (
                    <tr key={file.id} className="hover:bg-[#1c2128] transition-all group">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <FileIcon className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                          <div className="flex flex-col min-w-0">
                            <span className="text-blue-300 font-medium truncate whitespace-nowrap">{file.name}</span>
                            {file.status === 'parsing' && (
                              <div className="w-32 h-1 bg-gray-800 rounded-full mt-2 overflow-hidden">
                                <motion.div 
                                  className="h-full bg-blue-500"
                                  initial={{ width: 0 }}
                                  animate={{ width: `${file.progress || 0}%` }}
                                />
                              </div>
                            )}
                            {file.requiredCapabilities && (
                              <div className="flex gap-1 mt-1">
                                {file.requiredCapabilities.map(cap => (
                                  <span key={cap} className="text-[7px] px-1 bg-gray-800 text-gray-500 rounded border border-gray-700 uppercase font-mono">
                                    {cap}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span className={cn(
                          "font-medium tracking-tight whitespace-nowrap text-[10px]",
                          file.status === 'analyzing' ? "text-gray-500 animate-pulse" :
                          file.status === 'model_missing' ? "text-red-400" :
                          file.strategy.includes('Deterministic') ? "text-orange-400" :
                          file.strategy.includes('Matrix') ? "text-green-400" :
                          file.strategy.includes('Graph') ? "text-blue-300" :
                          file.strategy.includes('Structural') ? "text-blue-400" :
                          file.strategy.includes('Hybrid') ? "text-indigo-400" :
                          file.strategy.includes('Requirement') ? "text-cyan-400" :
                          "text-purple-400"
                        )}>
                          {file.status === 'analyzing' ? t.status_analyzing : 
                           file.status === 'model_missing' ? t.status_model_missing :
                           file.strategy.includes('Deterministic') ? t.strategy_static : 
                           file.strategy.includes('Matrix') ? t.strategy_matrix :
                           file.strategy.includes('Graph') ? t.strategy_graph :
                           file.strategy.includes('Structural') ? t.strategy_doc :
                           file.strategy.includes('Hybrid') ? t.strategy_rag : 
                           file.strategy.includes('Requirement') ? t.strategy_req :
                           t.strategy_multimodal}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-center">
                        {file.status === 'completed' ? (
                          <span className="text-gray-200 text-[10px] tabular-nums">{file.atomicRequirementsCount || '--'}</span>
                        ) : file.status === 'model_missing' ? (
                          <AlertCircle className="w-3.5 h-3.5 text-red-500 mx-auto" />
                        ) : file.status === 'error' ? (
                          <div className="flex flex-col items-center gap-1">
                            <XCircle className="w-3.5 h-3.5 text-red-500 mx-auto" />
                            <span className="text-[6px] text-red-500 uppercase">{t.fail}</span>
                          </div>
                        ) : (
                          <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin mx-auto" />
                        )}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-3 min-w-[120px]">
                          <button 
                            onClick={() => setSelectedLogs({ name: file.name, logs: file.extractionTrace || [] })}
                            className={cn(
                              "p-1.5 rounded transition-all flex items-center gap-2",
                              file.status === 'error' ? "bg-red-950/30 text-red-400 hover:bg-red-900/50" : 
                              file.status === 'completed' ? "hover:bg-brand-border text-gray-500 hover:text-green-400" :
                              "bg-blue-900/20 text-blue-400 hover:bg-blue-800/40 border border-blue-500/20"
                            )}
                            title="View Detailed Logs"
                          >
                            <FileSearch className="w-3.5 h-3.5" />
                            {file.status !== 'completed' && (
                              <span className="text-[7px] font-bold uppercase tracking-wider animate-pulse">Logs</span>
                            )}
                          </button>
                          {file.status === 'completed' ? (
                            <span className="text-green-400 font-bold uppercase tracking-tighter text-[9px]">{t.indexed}</span>
                          ) : file.status === 'model_missing' ? (
                            <div className="flex flex-col items-end gap-1">
                              <div className="flex items-center gap-1 text-red-400">
                                <AlertCircle className="w-3 h-3" />
                                <span className="font-bold uppercase tracking-tighter text-[8px]">{t.status_model_missing}</span>
                              </div>
                              {file.missingModels?.map((m, i) => (
                                <span key={i} className="text-[7px] text-gray-400 bg-red-950/20 px-1.5 py-0.5 rounded border border-red-500/20 whitespace-nowrap">
                                  {m}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <div className="flex flex-col items-end gap-1.5 min-w-0 flex-1">
                              <div className="flex items-center gap-2 text-blue-400 font-mono text-[8px] uppercase animate-pulse justify-end">
                                <Network className="w-2.5 h-2.5" />
                                <span className="whitespace-nowrap">{t.orchestrating}</span>
                              </div>
                              {file.extractionTrace && file.extractionTrace.length > 0 && (
                                <div className="max-w-[200px] truncate text-[7px] font-mono text-blue-300/60 bg-blue-900/10 px-1.5 py-0.5 rounded border border-blue-800/20 italic">
                                  {file.extractionTrace[file.extractionTrace.length - 1].split(']').pop()?.trim()}
                                </div>
                              )}
                            </div>
                          )}
                          <button 
                            onClick={() => setFiles(prev => prev.filter(f => f.id !== file.id))}
                            className="p-1 hover:bg-red-900/30 text-gray-600 hover:text-red-400 rounded transition-all opacity-0 group-hover:opacity-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          
          <div className="px-5 py-3 border-t border-brand-border bg-brand-sub/20 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <BrainCircuit className="w-3 h-3 text-blue-400" />
                <span className="text-[8px] font-mono text-gray-500 uppercase tracking-widest">{t.orchestrator}: v2.0-STABLE</span>
              </div>
            </div>
            <p className="text-[8px] font-mono text-gray-600 uppercase tracking-widest tabular-nums">
              {t.sync}: {new Date().toLocaleTimeString()}
            </p>
          </div>
        </div>
      </section>
      {/* Log Terminal Overlay */}
      <AnimatePresence>
        {selectedLogs && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => setSelectedLogs(null)}
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-2xl bg-brand-bg border border-brand-border rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b border-brand-border bg-brand-element flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Cpu className="w-4 h-4 text-blue-400" />
                  <h3 className="text-xs font-bold uppercase tracking-widest text-gray-100">
                    {t.terminal_log}: {selectedLogs.name}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => {
                      navigator.clipboard.writeText(selectedLogs.logs.join('\n'));
                      alert(t.logs_copied);
                    }}
                    className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold uppercase rounded transition-all"
                  >
                    {t.copy_all}
                  </button>
                  <button 
                    onClick={() => setSelectedLogs(null)}
                    className="p-1 hover:bg-gray-800 rounded text-gray-400 transition-colors"
                  >
                    <XCircle className="w-4 h-4" />
                  </button>
                </div>
              </div>
              
              <div className="flex-1 overflow-y-auto p-6 font-mono text-[10px] bg-black/50 space-y-1 scrollbar-thin scrollbar-thumb-blue-600/50 scrollbar-track-transparent hover:scrollbar-thumb-blue-500 pb-12">
                {selectedLogs.logs.map((log, i) => (
                  <div key={i} className={cn(
                    "flex gap-3 leading-relaxed py-1 border-b border-white/5",
                    log.includes('[ERROR]') || log.includes('[FATAL]') ? "text-red-400 bg-red-400/5" :
                    log.includes('[SUCCESS]') || log.includes('[READY]') ? "text-green-400" :
                    log.includes('[WARN]') ? "text-orange-300" :
                    "text-gray-400"
                  )}>
                    <span className="text-gray-600 select-none w-8 text-right grow-0 shrink-0">[{i}]</span>
                    <span className="whitespace-pre-wrap flex-1">{log}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

