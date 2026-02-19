import { Bot, ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';

interface AnnotationSummaryProps {
  summary: string;
}

export const AnnotationSummary = ({ summary }: AnnotationSummaryProps) => {
  const [isExpanded, setIsExpanded] = useState(true);

  return (
    <div className="border-b border-blue-900/30 bg-blue-950/20">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center gap-2 px-5 py-3 text-left cursor-pointer bg-transparent border-none text-sm text-blue-300 hover:bg-blue-950/40 transition-colors"
      >
        {isExpanded ?
          <ChevronDown size={14} />
        : <ChevronRight size={14} />}
        <Bot size={16} className="text-blue-400" />
        <span className="font-medium">AI Summary</span>
      </button>
      {isExpanded && (
        <div className="px-5 pb-4 pl-12 text-sm text-blue-200/80 leading-relaxed">{summary}</div>
      )}
    </div>
  );
};
