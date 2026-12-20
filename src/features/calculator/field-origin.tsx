import type { DraftField, FieldOrigin as Origin } from './workload-draft';

export function FieldOrigin({ field, origin }: { field: DraftField; origin: Origin }) {
  if (origin === 'explicit') return <><strong>Explicit.</strong> Your description supplied this value.</>;
  if (origin === 'unknown') return <><strong>Unknown.</strong> AI could not verify this value. Enter it manually.</>;
  const explanation = field === 'providerId' ? 'The catalog links the stated model to this provider.'
    : field === 'taskType' ? 'The activity you described matches this task category.'
    : 'AI derived this value from your description.';
  return (
    <>
      <strong>{origin === 'confirmed' ? 'Inferred and confirmed.' : 'Inferred.'}</strong>{' '}
      {explanation}{origin === 'inferred' && ' Confirm it or enter your own value.'}
    </>
  );
}
