import { describe, test, expect, beforeEach } from 'bun:test';
import { addCost, getCostState, formatCost, formatDuration, resetCostTracker } from '../cost-tracker.ts';

describe('Cost tracker', () => {
  beforeEach(() => {
    resetCostTracker();
  });

  test('adds cost correctly', () => {
    addCost('gpt-4o', 1000, 500);
    const state = getCostState();
    expect(state.totalInputTokens).toBe(1000);
    expect(state.totalOutputTokens).toBe(500);
    expect(state.apiCallCount).toBe(1);
    expect(state.totalCost).toBeGreaterThan(0);
  });

  test('accumulates multiple calls', () => {
    addCost('gpt-4o', 1000, 500);
    addCost('gpt-4o', 2000, 1000);
    const state = getCostState();
    expect(state.totalInputTokens).toBe(3000);
    expect(state.totalOutputTokens).toBe(1500);
    expect(state.apiCallCount).toBe(2);
  });

  test('handles unknown model with default rates', () => {
    addCost('unknown-model-xyz', 1000, 1000);
    const state = getCostState();
    expect(state.totalCost).toBeGreaterThan(0);
    expect(state.apiCallCount).toBe(1);
  });

  test('formatCost handles small values', () => {
    expect(formatCost(0.001)).toBe('$0.0010');
    expect(formatCost(0.5)).toBe('$0.50');
    expect(formatCost(10)).toBe('$10.00');
  });

  test('formatDuration handles various ranges', () => {
    expect(formatDuration(500)).toBe('500ms');
    expect(formatDuration(5000)).toBe('5.0s');
    expect(formatDuration(120000)).toBe('2m 0s');
  });
});
