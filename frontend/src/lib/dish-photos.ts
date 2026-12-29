// Public-domain photographs; a catalog upload always takes precedence.
export function dishPhoto(name: string, imageUrl?: string | null): string | null {
  if (imageUrl) return imageUrl;
  const normalized = name.trim().toLowerCase();
  if (normalized === "chicken karahi") return "https://upload.wikimedia.org/wikipedia/commons/thumb/b/be/Punjabi_Chicken_Karahi.JPG/1280px-Punjabi_Chicken_Karahi.JPG";
  if (normalized === "chicken biryani") return "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/25/Briyani_food.jpg/960px-Briyani_food.jpg";
  if (normalized === "garlic naan") return "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d8/Restaurant_Rajasthan_%28Paris%29_-_Garlic_Naan_%282%29.jpg/1280px-Restaurant_Rajasthan_%28Paris%29_-_Garlic_Naan_%282%29.jpg";
  if (normalized === "masala chai") return "https://upload.wikimedia.org/wikipedia/commons/thumb/0/04/Masala_Chai.JPG/1280px-Masala_Chai.JPG";
  if (normalized === "sweet lassi") return "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/29/Punjabi_Lassi.JPG/960px-Punjabi_Lassi.JPG";
  if (normalized === "vegetable samosa") return "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b3/Samosa_img.jpg/960px-Samosa_img.jpg";
  if (normalized === "seekh kebab") return "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/71/Seekh_Kabab.JPG/1280px-Seekh_Kabab.JPG";
  return null;
}
