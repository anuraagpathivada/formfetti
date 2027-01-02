type Props = Record<string, any>;

/** Pega's '25+ field warning ("Show field input warning"), the way Pega's own React SDK 26.1 fields show it
 *  (lib/components/field/TextInput: `showFieldMessage && messageConfig.visibility && !readOnly`, then
 *  `messageConfig.content` in the helper text's place). PConnect resolves the visibility expression before the props
 *  arrive. Never an error: it does not block Submit (live 26.1.1, 2026-12-07). An error message takes its place. */
export function fieldWarningOf(props: Props): string {
  const config = props.messageConfig ?? {};
  if (!props.showFieldMessage || !config.visibility || props.readOnly || props.displayMode || props.validatemessage) return '';
  return typeof config.content === 'string' ? config.content : '';
}
