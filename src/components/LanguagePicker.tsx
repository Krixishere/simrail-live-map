'use client';

import { Languages } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LOCALES, useI18n, type LocaleCode } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export function LanguagePicker({ className }: { className?: string }) {
  const { locale, setLocale } = useI18n();

  return (
    <Select value={locale} onValueChange={(value) => setLocale(value as LocaleCode)}>
      <SelectTrigger
        className={cn('h-9 w-[10.5rem] border-border bg-card/60 backdrop-blur', className)}
        aria-label="Language"
      >
        {/* Inline display wins over the trigger's `[&>span]:line-clamp-1`, which
            would otherwise turn this row into a box and wrap the icon. */}
        <span className="flex min-w-0 items-center gap-2" style={{ display: 'flex' }}>
          <Languages className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <SelectValue />
        </span>
      </SelectTrigger>

      <SelectContent>
        {LOCALES.map((entry) => (
          <SelectItem key={entry.code} value={entry.code}>
            <span className="flex items-center gap-2">
              <span aria-hidden>{entry.flag}</span>
              {entry.label}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
