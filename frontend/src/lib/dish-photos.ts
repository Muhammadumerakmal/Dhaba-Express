// Public-domain photographs; a catalog upload always takes precedence.
export function dishPhoto(name: string, imageUrl?: string | null): string | null {
  if (imageUrl) return imageUrl;
  const normalized = name.trim().toLowerCase();
  if (normalized === "chicken karahi") return "https://upload.wikimedia.org/wikipedia/commons/thumb/b/be/Punjabi_Chicken_Karahi.JPG/1280px-Punjabi_Chicken_Karahi.JPG";
  if (normalized === "chicken biryani") return "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/25/Briyani_food.jpg/960px-Briyani_food.jpg";
  return null;
}
