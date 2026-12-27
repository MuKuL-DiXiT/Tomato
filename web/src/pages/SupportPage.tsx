import { useMutation } from '@tanstack/react-query';
import { MessageSquare, Send } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { api } from '../api';
import type { Answer } from '../types';
import { Button, Card, EmptyState, ErrorState, PageHeader } from '../ui';

const QUICK_QUESTIONS = [
  'Where is my order?',
  'Why is my order late?',
  'What is my delivery status?',
  'Has a delivery partner been assigned?',
];

export default function SupportPage() {
  const [question, setQuestion] = useState('');
  const [log, setLog] = useState<{ from: 'you' | 'support'; text: string }[]>([]);

  const ask = useMutation({
    mutationFn: (text: string) => api<Answer>('POST', '/api/support/ask', { question: text }),
    onSuccess: (reply, text) => {
      setLog((l) => [...l, { from: 'you', text }, { from: 'support', text: reply.answer }]);
      setQuestion('');
    },
  });

  const submitQuestion = () => {
    const trimmed = question.trim();
    if (!trimmed || ask.isPending) return;
    ask.mutate(trimmed);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitQuestion();
    }
  };

  return (
    <div className="support-shell">
      <PageHeader
        backTo="/"
        backLabel="Back"
        title="Tomato Support"
        subtitle="Ask about your latest order, delivery status, or ETA."
      />

      <div className="chip-row" role="group" aria-label="Suggested questions">
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            className="chip"
            disabled={ask.isPending}
            onClick={() => ask.mutate(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <Card className="support-chat-card">
        <div className="chat support-log" role="log" aria-label="Support conversation">
          {log.length === 0 && (
            <EmptyState
              icon={<MessageSquare size={24} aria-hidden="true" />}
              title="How can we help?"
              description="Choose a suggested question above or type your own below."
            />
          )}
          {log.map((m, i) => (
            <p key={i} className={`bubble ${m.from}`} style={{ whiteSpace: 'pre-wrap' }}>
              <span className="sr-only">{m.from === 'you' ? 'You: ' : 'Support: '}</span>
              {m.text}
            </p>
          ))}
          {ask.isPending && (
            <p className="bubble support" aria-live="polite">
              Looking into your order…
            </p>
          )}
        </div>

        {ask.error && (
          <ErrorState
            error={ask.error}
            onRetry={ask.variables ? () => ask.mutate(ask.variables) : undefined}
          />
        )}

        <form
          className="support-composer"
          onSubmit={(e) => {
            e.preventDefault();
            submitQuestion();
          }}
        >
          <label style={{ flex: 1 }}>
            <span className="sr-only">Your question</span>
            <textarea
              className="ds-input support-textarea"
              rows={2}
              value={question}
              maxLength={2000}
              placeholder="Ask about your latest order… (Enter to send, Shift+Enter for new line)"
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={handleKeyDown}
            />
          </label>
          <Button
            type="submit"
            loading={ask.isPending}
            disabled={!question.trim() || ask.isPending}
          >
            <Send size={16} aria-hidden="true" />
            <span>Send</span>
          </Button>
        </form>
      </Card>
    </div>
  );
}
