import { describe, it, expect, vi } from 'vitest';
import {
  DEFAULT_COLUMNS,
  SYSTEM_COLUMN_KEYS,
  ALWAYS_ACTIVE_COLUMN_KEYS,
} from './useColumnSchemas';

// Importing useColumnSchemas loads the real Supabase client, which needs env vars that CI does not set.
vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/supabaseMock")).supabaseMock.client,
}));

describe('column schema defaults', () => {
  it('starts with a required, active Title column', () => {
    expect(DEFAULT_COLUMNS[0]).toEqual({
      key: 'title',
      label: 'Title',
      type: 'text',
      order: 0,
      active: true,
      required: true,
      width: 'normal',
    });
  });

  it('uses the brand column type for the brand default', () => {
    const brand = DEFAULT_COLUMNS.find((c) => c.key === 'brand');
    expect(brand?.type).toBe('brand');
  });

  it('treats title as a system column', () => {
    expect(SYSTEM_COLUMN_KEYS.has('title')).toBe(true);
  });

  it('keeps title always active', () => {
    expect(ALWAYS_ACTIVE_COLUMN_KEYS.has('title')).toBe(true);
  });
});
