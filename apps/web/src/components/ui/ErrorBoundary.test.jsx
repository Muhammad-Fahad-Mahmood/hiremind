// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ErrorBoundary } from './index.jsx';

vi.mock('../../store/AppStore', () => ({ useApp: () => ({ toasts: [] }) }));
afterEach(cleanup);

function Boom({ message }) { throw new Error(message); }

describe('ErrorBoundary', () => {
  it('shows a recovery message instead of a blank page when a page crashes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary resetKey="/a"><Boom message="x is undefined" /></ErrorBoundary>);
    expect(screen.getByRole('alert').textContent).toMatch(/Something went wrong on this page/);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
  it('offers a reload when a new deploy removed the chunk the tab was using', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary resetKey="/a"><Boom message="Failed to fetch dynamically imported module: /assets/StudentApp-x.js" /></ErrorBoundary>);
    expect(screen.getByRole('alert').textContent).toMatch(/newer version/);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
  it('clears the error when the user navigates elsewhere', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(<ErrorBoundary resetKey="/a"><Boom message="bad" /></ErrorBoundary>);
    rerender(<ErrorBoundary resetKey="/b"><p>fine</p></ErrorBoundary>);
    expect(screen.getByText('fine')).toBeTruthy();
    fireEvent.click(document.body);
  });
});
