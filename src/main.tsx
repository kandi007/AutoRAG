import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// 确保开发者工具可访问，并输出启动日志
console.info('%c [SYS] 智能技术文档分析系统已启动', 'color: #3b82f6; font-weight: bold; font-size: 14px;');
console.info('%c [新窗口打开提示]', 'color: #10b981; font-weight: bold;');
console.info('👉 请点击预览窗口【右上方】的小方块箭头图标，在新标签页打开本项目。');
console.info('👉 在新标签页按 F12 查看详细的网络请求与 Mixed Content 拦截详情。');
console.info('%c [DEBUG] 无法连接？', 'color: #f59e0b; font-weight: bold;');
console.info('1. 必须在独立窗口打开。');
console.info('2. 必须在地址栏左侧锁头设置中“允许不安全内容 (Insecure content)”。');
console.info('3. 检查模型电脑防火墙是否允许 4001 / 1234 端口。');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
