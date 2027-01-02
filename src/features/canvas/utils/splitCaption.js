export const splitCaption = (caption) => {
  if (!caption) return { primaryTitle: '', secondaryTitle: '' };
  const idx = caption.indexOf(',');
  if (idx === -1) return { primaryTitle: caption, secondaryTitle: '' };
  return {
    primaryTitle: caption.slice(0, idx).trim(),
    secondaryTitle: caption.slice(idx + 1).trim(),
  };
};
