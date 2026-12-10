import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Chip } from './Chip';
import { SegmentedControl } from './SegmentedControl';
import { Sheet } from './Sheet';

type Category = 'sabzi' | 'kathol' | 'fruit';

function CategoryPicker() {
  const [value, setValue] = useState<Category | null>(null);
  return (
    <SegmentedControl<Category>
      label="Lunch category"
      value={value}
      onChange={setValue}
      options={[
        { value: 'sabzi', label: 'Regular Sabzi' },
        { value: 'kathol', label: 'Kathol' },
        { value: 'fruit', label: 'Fruit Sabzi' },
      ]}
    />
  );
}

describe('SegmentedControl (single choice)', () => {
  it('allows only one option to be selected at a time', async () => {
    const user = userEvent.setup();
    render(<CategoryPicker />);
    await user.click(screen.getByRole('radio', { name: 'Kathol' }));
    await user.click(screen.getByRole('radio', { name: 'Fruit Sabzi' }));
    const checked = screen
      .getAllByRole('radio')
      .filter((r) => r.getAttribute('aria-checked') === 'true');
    expect(checked.map((r) => r.textContent)).toEqual(['Fruit Sabzi']);
  });

  it('supports arrow-key navigation', async () => {
    const user = userEvent.setup();
    render(<CategoryPicker />);
    await user.click(screen.getByRole('radio', { name: 'Regular Sabzi' }));
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Kathol' })).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('radio', { name: 'Fruit Sabzi' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});

function AccompanimentChips() {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <>
      {['Roti', 'Rice', 'Paratha'].map((name) => (
        <Chip
          key={name}
          selected={selected.includes(name)}
          onSelectedChange={(on) =>
            setSelected((all) => (on ? [...all, name] : all.filter((n) => n !== name)))
          }
        >
          {name}
        </Chip>
      ))}
    </>
  );
}

describe('Chip (independent multi-select)', () => {
  it('allows several chips on at once and toggles independently', async () => {
    const user = userEvent.setup();
    render(<AccompanimentChips />);
    await user.click(screen.getByRole('button', { name: 'Roti' }));
    await user.click(screen.getByRole('button', { name: 'Rice' }));
    expect(screen.getByRole('button', { name: 'Roti' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Rice' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Roti' }));
    expect(screen.getByRole('button', { name: 'Roti' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Rice' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Sheet', () => {
  it('renders an accessible modal dialog and closes on Escape and backdrop click', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Sheet open onClose={onClose} title="Add stock" description="Record a purchase">
        <button type="button">Save</button>
      </Sheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Add stock' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('Record a purchase');

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByTestId('sheet-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('traps focus inside the sheet', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Outside</button>
        <Sheet open onClose={() => {}} title="Trap">
          <button type="button">Inside</button>
        </Sheet>
      </>,
    );
    // Focus starts on the first focusable element (the Close button), then cycles inside.
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Inside' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  it('renders nothing when closed', () => {
    render(
      <Sheet open={false} onClose={() => {}} title="Hidden">
        content
      </Sheet>,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
