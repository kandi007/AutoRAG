/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ParsingStrategy = 
  | 'Deterministic (Script)' 
  | 'Hybrid (SQL + LLM)' 
  | 'Semantic (OCR + Multimodal LLM)'
  | 'Spatial Matrix Mapping'
  | 'Topology Graph Recognition'
  | 'Layout-Aware Structural Parsing';

export type Language = 'en' | 'zh';

export interface FileSource {
  id: string;
  name: string;
  type: string;
  size: number;
  strategy: ParsingStrategy | string;
  status: 'pending' | 'analyzing' | 'parsing' | 'completed' | 'error' | 'model_missing';
  progress?: number;
  atomicRequirementsCount?: number;
  requiredCapabilities?: string[];
  missingModels?: string[];
  extractionTrace?: string[]; // 用于存放解析过程中的证据日志，增加信任感
}

export interface Citation {
  fileId: string;
  fileName: string;
  lineNumber?: number;
  nodeId?: string;
  requirementId?: string;
  chunk: string;
  metadata?: {
    index: number;
    total: number;
    section?: string;
  };
}

export interface VectorChunk {
  id: string;
  content: string;
  embedding: number[];
  fileName: string;
  fileId: string;
  metadata?: {
    index: number;
    total: number;
    section?: string;
  };
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  timestamp: Date;
}
