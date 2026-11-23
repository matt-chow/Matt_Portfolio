import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Rotary, Slider, Toggle } from '../src/ui/Controls';

afterEach(cleanup);

const stops = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }, { value: 'c', label: 'Gamma' }];

function Harness() {
  const [v, setV] = useState('a');
  const [on, setOn] = useState(false);
  return (
    <>
      <Slider label="Year" stops={stops} value={v} onChange={setV} />
      <Rotary label="View" stops={stops} value={v} onChange={setV} />
      <Toggle checked={on} onChange={setOn}>Experience</Toggle>
    </>
  );
}

describe('physical controls', () => {
  it('the encoder steps one detent per key, clamps at its ends, and stays in sync with the slider', () => {
    render(<Harness />);
    const knob = screen.getByRole('slider', { name: 'View' });
    expect(knob.getAttribute('aria-valuetext')).toBe('Alpha');
    fireEvent.keyDown(knob, { key: 'ArrowLeft' });
    expect(knob.getAttribute('aria-valuetext')).toBe('Alpha');
    fireEvent.keyDown(knob, { key: 'ArrowRight' });
    expect(knob.getAttribute('aria-valuetext')).toBe('Beta');
    fireEvent.keyDown(knob, { key: 'End' });
    expect(knob.getAttribute('aria-valuenow')).toBe('2');
    const range = screen.getByLabelText('Year') as HTMLInputElement;
    expect(range.value).toBe('2');
    expect(range.getAttribute('aria-valuetext')).toBe('Gamma');
    fireEvent.change(range, { target: { value: '0' } });
    expect(knob.getAttribute('aria-valuetext')).toBe('Alpha');
  });

  it('the toggle is a named switch', () => {
    render(<Harness />);
    const sw = screen.getByRole('switch', { name: 'Experience' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('true');
  });
});
