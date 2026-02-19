import { Bot } from 'lucide-react';

interface AnnotationInlineCommentProps {
  body: string;
  colSpan?: number;
}

export const AnnotationInlineComment = ({ body, colSpan = 3 }: AnnotationInlineCommentProps) => {
  return (
    <tr>
      <td colSpan={colSpan} className="p-0">
        <div className="flex items-start gap-2 px-5 py-2 bg-blue-950/20 border-b border-blue-900/30 text-sm">
          <Bot size={14} className="text-blue-400 mt-0.5 shrink-0" />
          <span className="text-blue-200/80 leading-relaxed">{body}</span>
        </div>
      </td>
    </tr>
  );
};
