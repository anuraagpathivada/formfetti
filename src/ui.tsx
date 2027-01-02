import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Accordion as AccordionPrimitive, Avatar as AvatarPrimitive, Checkbox as CheckboxPrimitive, Label as LabelPrimitive, Progress as ProgressPrimitive, RadioGroup as RadioPrimitive, Select as SelectPrimitive, Separator as SeparatorPrimitive, Slider as SliderPrimitive, Switch as SwitchPrimitive, Tabs as TabsPrimitive } from 'radix-ui';
import { Check, ChevronDown, Circle } from 'lucide-react';

// shadcn/ui components (new-york style) adapted for the studio canvas.
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90',
        destructive: 'bg-destructive text-white shadow-sm hover:bg-destructive/90',
        outline: 'border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground',
        secondary: 'bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: { default: 'h-9 px-4 py-2', sm: 'h-8 rounded-md px-3 text-xs', lg: 'h-10 rounded-md px-8' },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);
export function Button({ className, variant, size, ...props }: ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return <button data-slot="button" data-variant={variant ?? 'default'} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export const badgeVariants = cva('inline-flex w-fit items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold', {
  variants: {
    variant: {
      default: 'border-transparent bg-primary text-primary-foreground',
      secondary: 'border-transparent bg-secondary text-secondary-foreground',
      success: 'border-transparent bg-success/15 text-success',
      warning: 'border-transparent bg-warning/15 text-warning',
      destructive: 'border-transparent bg-destructive/15 text-destructive',
      outline: 'text-foreground',
    },
  },
  defaultVariants: { variant: 'default' },
});
export function Badge({ className, variant, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export const Card = ({ className, ...props }: ComponentProps<'div'>) => <div data-slot="card" className={cn('rounded-xl border bg-card text-card-foreground shadow-sm', className)} {...props} />;

export const Input = ({ className, ...props }: ComponentProps<'input'>) => <input data-slot="input" className={cn('flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)} {...props} />;
export const Textarea = ({ className, ...props }: ComponentProps<'textarea'>) => <textarea data-slot="textarea" className={cn('flex min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)} {...props} />;
export const Label = ({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) => <LabelPrimitive.Root className={cn('text-sm font-medium leading-none text-foreground', className)} {...props} />;

export interface ChoiceOption { label: string; value: string }
export function Select({ options, placeholder, id, defaultValue, onValueChange }: { options: ChoiceOption[]; placeholder?: string; id?: string; defaultValue?: string; onValueChange?: (value: string) => void }) {
  return <SelectPrimitive.Root defaultValue={defaultValue} onValueChange={onValueChange}>
    <SelectPrimitive.Trigger id={id} data-slot="select-trigger" className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs data-[placeholder]:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring">
      <SelectPrimitive.Value placeholder={placeholder ?? 'Select an option'} /><SelectPrimitive.Icon><ChevronDown className="size-4 opacity-50" /></SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
    <SelectPrimitive.Portal><SelectPrimitive.Content position="popper" sideOffset={4} className="relative z-50 max-h-72 min-w-[8rem] w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md">
      <SelectPrimitive.Viewport className="p-1">{options.map(option => <SelectPrimitive.Item key={option.value} value={option.value} className="relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-2 pr-8 text-sm outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground">
        <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText><SelectPrimitive.ItemIndicator className="absolute right-2"><Check className="size-4" /></SelectPrimitive.ItemIndicator>
      </SelectPrimitive.Item>)}</SelectPrimitive.Viewport>
    </SelectPrimitive.Content></SelectPrimitive.Portal>
  </SelectPrimitive.Root>;
}

export const Checkbox = ({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) => <CheckboxPrimitive.Root className={cn('peer size-4 shrink-0 rounded-[4px] border border-primary shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground', className)} {...props}>
  <CheckboxPrimitive.Indicator className="flex items-center justify-center"><Check className="size-3.5" /></CheckboxPrimitive.Indicator>
</CheckboxPrimitive.Root>;

export const Switch = ({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) => <SwitchPrimitive.Root className={cn('peer inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:bg-primary data-[state=unchecked]:bg-input', className)} {...props}>
  <SwitchPrimitive.Thumb className="pointer-events-none block size-4 rounded-full bg-background shadow-lg transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0" />
</SwitchPrimitive.Root>;

export function RadioGroup({ options, name, defaultValue, onValueChange }: { options: ChoiceOption[]; name: string; defaultValue?: string; onValueChange?: (value: string) => void }) {
  // T0-2: an unanswered radio group has no choice checked (defaultValue=options[0] showed one selected but held no value,
  // so clicking it captured nothing).
  return <RadioPrimitive.Root className="grid gap-2" defaultValue={defaultValue} aria-label={name} onValueChange={onValueChange}>{options.map((option, index) => <div key={`${option.value}-${index}`} className="flex items-center gap-2">
    <RadioPrimitive.Item id={`${name}-${index}`} value={option.value} className="aspect-square size-4 rounded-full border border-primary text-primary shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <RadioPrimitive.Indicator className="flex items-center justify-center"><Circle className="size-2.5 fill-primary" /></RadioPrimitive.Indicator>
    </RadioPrimitive.Item><Label htmlFor={`${name}-${index}`} className="font-normal">{option.label}</Label>
  </div>)}</RadioPrimitive.Root>;
}

export const Slider = (props: ComponentProps<typeof SliderPrimitive.Root>) => <SliderPrimitive.Root className="relative flex w-full touch-none select-none items-center" {...props}>
  <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-primary/20"><SliderPrimitive.Range className="absolute h-full bg-primary" /></SliderPrimitive.Track>
  <SliderPrimitive.Thumb className="block size-4 rounded-full border border-primary/50 bg-background shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Value" />
</SliderPrimitive.Root>;

export interface TitledBody { label: string; body: string }
export function Tabs({ tabs }: { tabs: TitledBody[] }) {
  return <TabsPrimitive.Root defaultValue="0" className="flex flex-col gap-2">
    <TabsPrimitive.List className="inline-flex h-9 w-fit max-w-full items-center overflow-x-auto rounded-lg bg-muted p-1 text-muted-foreground">{tabs.map((tab, index) => <TabsPrimitive.Trigger key={index} value={String(index)} className="inline-flex items-center justify-center rounded-md px-3 py-1 text-sm font-medium whitespace-nowrap transition-all data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm">{tab.label}</TabsPrimitive.Trigger>)}</TabsPrimitive.List>
    {tabs.map((tab, index) => <TabsPrimitive.Content key={index} value={String(index)} className="rounded-lg border p-4 text-sm text-muted-foreground">{tab.body}</TabsPrimitive.Content>)}
  </TabsPrimitive.Root>;
}

export function Accordion({ items }: { items: TitledBody[] }) {
  return <AccordionPrimitive.Root type="single" collapsible defaultValue="0" className="w-full">{items.map((item, index) => <AccordionPrimitive.Item key={index} value={String(index)} className="border-b">
    <AccordionPrimitive.Header className="flex"><AccordionPrimitive.Trigger className="flex flex-1 items-center justify-between py-3 text-left text-sm font-medium hover:underline [&[data-state=open]>svg]:rotate-180">{item.label}<ChevronDown className="size-4 text-muted-foreground transition-transform" /></AccordionPrimitive.Trigger></AccordionPrimitive.Header>
    <AccordionPrimitive.Content className="pb-3 text-sm text-muted-foreground">{item.body}</AccordionPrimitive.Content>
  </AccordionPrimitive.Item>)}</AccordionPrimitive.Root>;
}

export function Table({ rows, label }: { rows: string[][]; label?: string }) {
  const [head = [], ...body] = rows;
  // A table that scrolls sideways can be reached and scrolled with the keyboard (WCAG 2.1.1).
  return <div className="relative w-full overflow-auto rounded-md border" tabIndex={0} role="region" aria-label={label || 'Table'}><table className="w-full caption-bottom text-sm">
    <thead className="[&_tr]:border-b"><tr>{head.map((cell, index) => <th key={index} className="h-10 px-3 text-left align-middle font-medium text-muted-foreground">{cell}</th>)}</tr></thead>
    <tbody className="[&_tr:last-child]:border-0">{body.map((row, index) => <tr key={index} className="border-b transition-colors hover:bg-muted/50">{head.map((_, cell) => <td key={cell} className="p-3 align-middle">{row[cell] ?? ''}</td>)}</tr>)}</tbody>
  </table></div>;
}

export const Avatar = ({ name }: { name: string }) => <AvatarPrimitive.Root className="relative flex size-10 shrink-0 overflow-hidden rounded-full">
  <AvatarPrimitive.Fallback className="flex size-full items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">{name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '?'}</AvatarPrimitive.Fallback>
</AvatarPrimitive.Root>;

export const alertVariants = cva('relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border px-4 py-3 text-sm has-[>svg]:grid-cols-[1rem_1fr] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5', {
  variants: { variant: { default: 'bg-card text-card-foreground', destructive: 'bg-card text-destructive [&>svg]:text-current', success: 'bg-card text-success', warning: 'bg-card text-warning' } },
  defaultVariants: { variant: 'default' },
});

export const Progress = ({ value, 'aria-label': label }: { value: number; 'aria-label'?: string }) => <ProgressPrimitive.Root value={value} aria-label={label} className="relative h-2 w-full overflow-hidden rounded-full bg-primary/20">
  <ProgressPrimitive.Indicator className="h-full w-full flex-1 bg-primary transition-all" style={{ transform: `translateX(-${100 - value}%)` }} />
</ProgressPrimitive.Root>;

export const Separator = () => <SeparatorPrimitive.Root className="h-px w-full shrink-0 bg-border" />;
