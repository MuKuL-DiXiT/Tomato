import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, MessageSquare } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import type { Answer } from '../types';
import { ErrorNote } from '../ui';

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
  const QUICK = ['Where is my order?', 'Why is my order late?', 'What is my delivery status?'];

  return (
    <div className="stack-lg" style={{ maxWidth: 680 }}>
      <Link className="back inline-icon" to="/">
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Back</span>
      </Link>
      <h1 className="inline-icon" style={{ margin: 0 }}>
        <MessageSquare size={22} aria-hidden="true" />
        <span>Tomato Support</span>
      </h1>
      <div className="chip-row">
        {QUICK.map((q) => (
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
      <div className="card">
        <div
          className="chat"
          role="log"
          aria-label="Support conversation"
          style={{ maxHeight: 420 }}
        >
          {log.length === 0 && (
            <p className="empty">Ask about your latest order, delivery status, or ETA.</p>
          )}
          {log.map((m, i) => (
            <p key={i} className={`bubble ${m.from}`}>
              {m.text}
            </p>
          ))}
          {ask.isPending && <p className="loading">Looking into it…</p>}
        </div>
        {ask.error && <ErrorNote error={ask.error} />}
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            if (question.trim()) ask.mutate(question.trim());
          }}
        >
          <label>
            <span className="sr-only">Your question</span>
            <input
              value={question}
              maxLength={2000}
              placeholder="Ask about your latest order"
              onChange={(e) => setQuestion(e.target.value)}
            />
          </label>
          <button type="submit" disabled={!question.trim() || ask.isPending}>
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
