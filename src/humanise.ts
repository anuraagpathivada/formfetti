/** A property name as words people read ("RecipeTitle" → "Recipe title"; the last part of a page path). */
export function humanise(property: string): string {
  const leaf = property.split('.').filter(Boolean).pop() ?? '';
  const words = leaf.replace(/_/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  return words.map((word, index) => index === 0 ? word[0].toUpperCase() + word.slice(1) : /^[A-Z\d]+$/.test(word) ? word : word.toLowerCase()).join(' ');
}
