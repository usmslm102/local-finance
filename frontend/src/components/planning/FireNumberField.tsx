import { useEffect, useId, useState } from 'react'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { parseFireNumber } from '@/lib/fire-display'

// Keep the text being edited separate from its numeric value: "6." and "6.0"
// must survive a render so a user can finish typing a decimal.
export function FireNumberField({ label, value, onChange, description, masked }: {
  label: string; value: number; onChange: (value: number) => void
  description?: string; masked: boolean
}) {
  const id = useId()
  const [text, setText] = useState(() => Number.isFinite(value) ? String(value) : '')
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (!focused && Number.isFinite(value)) setText(String(value))
  }, [value, focused])
  return <Field>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Input id={id} type={masked ? 'password' : 'text'} inputMode="decimal"
      autoComplete="off" value={text} aria-invalid={!Number.isFinite(value)}
      aria-describedby={description ? id + '-help' : undefined}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onChange={event => {
        setText(event.target.value)
        onChange(parseFireNumber(event.target.value) ?? Number.NaN)
      }} />
    {description && <FieldDescription id={id + '-help'}>{description}</FieldDescription>}
  </Field>
}
