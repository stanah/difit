import { Bot, ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';

interface AnnotationBannerProps {
  reason: string;
}

export const AnnotationBanner = ({ reason }: AnnotationBannerProps) => {
  const [isExpanded, setIsExpanded] = useState(true);

  return (
    <div className="border-b border-github-border bg-blue-950/30">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center gap-2 px-5 py-2 text-left cursor-pointer bg-transparent border-none text-sm text-blue-300 hover:bg-blue-950/50 transition-colors"
      >
        {isExpanded ?
          <ChevronDown size={14} />
        : <ChevronRight size={14} />}
        <Bot size={14} className="text-blue-400" />
        <span className="text-xs font-medium text-blue-400 uppercase tracking-wide">
          AI annotation
        </span>
      </button>
      {isExpanded && (
        <div className="px-5 pb-3 pl-12 text-sm text-blue-200/80 leading-relaxed">{reason}</div>
      )}
    </div>
  );
};
