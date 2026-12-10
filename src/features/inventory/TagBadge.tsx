import { Badge, type BadgeTone } from '@/components/ui';
import type { Tag } from './catalogue';

export function TagBadge({ tag }: { tag: Pick<Tag, 'name' | 'color'> }) {
  return <Badge tone={tag.color as BadgeTone}>{tag.name}</Badge>;
}
