import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ThinkingStatus } from '@/components/chat/ThinkingStatus';

describe('ThinkingStatus', () => {
  it('is an always-mounted status region, empty while idle', () => {
    render(<ThinkingStatus active={false} label="Thinking..." />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('announces the label while a reply is pending', () => {
    const { rerender } = render(<ThinkingStatus active={false} label="Thinking..." />);
    const region = screen.getByRole('status');
    rerender(<ThinkingStatus active label="Thinking..." />);
    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent('Thinking...');
    rerender(<ThinkingStatus active={false} label="Thinking..." />);
    expect(region).toBeEmptyDOMElement();
  });
});
