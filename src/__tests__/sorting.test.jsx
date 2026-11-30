import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DataTable } from '../components/ui.jsx';

const rows = [{ id: 1, name: 'Chirag', roll: 3, pct: 50 }, { id: 2, name: 'Aarav', roll: 10, pct: 90 }, { id: 3, name: 'Bhavna', roll: 2, pct: null }];
const order = () => [...document.querySelectorAll('tbody tr')].map((tr) => tr.cells[0].textContent);

describe('sorting a table by its column headers', () => {
  it('sorts by a key, by a value function and by a comparator of two rows, both ways, and clears on the third click', () => {
    render(<DataTable rowKey="id" rows={rows} columns={[
      { label: 'Name', key: 'name', render: (r) => r.name },
      { label: 'Roll', sort: (r) => r.roll, render: (r) => r.roll },
      { label: 'Share', sort: (a, b) => (a.pct ?? -1) - (b.pct ?? -1), render: (r) => r.pct ?? '—' },
    ]} />);
    expect(order()).toEqual(['Chirag', 'Aarav', 'Bhavna']);
    fireEvent.click(screen.getByRole('button', { name: /Name/ }));
    expect(order()).toEqual(['Aarav', 'Bhavna', 'Chirag']);
    fireEvent.click(screen.getByRole('button', { name: /Name/ }));
    expect(order()).toEqual(['Chirag', 'Bhavna', 'Aarav']);
    fireEvent.click(screen.getByRole('button', { name: /Name/ }));
    expect(order()).toEqual(['Chirag', 'Aarav', 'Bhavna']);
    fireEvent.click(screen.getByRole('button', { name: /Roll/ })); // numbers, not text: 2, 3, 10
    expect(order()).toEqual(['Bhavna', 'Chirag', 'Aarav']);
    fireEvent.click(screen.getByRole('button', { name: /Share/ })); // a comparator of two rows
    expect(order()).toEqual(['Bhavna', 'Chirag', 'Aarav']);
    fireEvent.click(screen.getByRole('button', { name: /Share/ }));
    expect(order()).toEqual(['Aarav', 'Chirag', 'Bhavna']);
  });
});
