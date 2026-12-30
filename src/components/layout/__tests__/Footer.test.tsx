import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Footer } from '../Footer';

describe('Footer', () => {
  it("affiche l'année 2026", () => {
    render(<Footer />);

    expect(screen.getByRole('contentinfo')).toHaveTextContent('2026');
  });
});
