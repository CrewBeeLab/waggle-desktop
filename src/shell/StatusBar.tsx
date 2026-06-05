import { cn } from '@/lib/utils';
import { Circle, Globe, Cpu, AlertTriangle } from 'lucide-react';

export function StatusBar() {
  return (
    <div className="h-6 border-t border-wg-border-subtle bg-wg-bg-shell flex items-center px-4 justify-between text-[11px] text-wg-text-faint flex-shrink-0">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1.5 hover:text-wg-text-secondary cursor-pointer transition-colors">
          <Globe size={12} className="text-wg-cyan" />
          <span>Local Server (Connected)</span>
        </div>
        <div className="flex items-center gap-1.5 hover:text-wg-text-secondary cursor-pointer transition-colors">
          <Circle size={8} className="fill-wg-cyan text-wg-cyan" />
          <span>SSE Stream Active</span>
        </div>
      </div>
      
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1.5 hover:text-wg-text-secondary cursor-pointer transition-colors">
          <AlertTriangle size={12} className="text-wg-honey" />
          <span>0 Warnings</span>
        </div>
        <div className="flex items-center gap-1.5 hover:text-wg-text-secondary cursor-pointer transition-colors">
          <Cpu size={12} />
          <span>Local Worker</span>
        </div>
        <div className="hover:text-wg-text-secondary cursor-pointer transition-colors">
          <span className="font-mono">14ms latency</span>
        </div>
      </div>
    </div>
  );
}
