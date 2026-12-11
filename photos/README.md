# Photos for MealMate

Put your photos in the folders below, named **exactly** as listed (lowercase, hyphens).
The extension can be `.jpg`, `.jpeg`, `.png` or `.webp`. Example: `photos/food/bhindi.jpg`.

You don't need every photo. Anything missing falls back automatically (a dish uses its
category photo; otherwise a designed tile is shown).

**Rules**

- Vegetarian only: no meat, fish or egg anywhere in the picture.
- No watermarks, text or logos. Use only photos you own or are licensed to use (for example
  Unsplash or Pexels, or your own).
- Bigger is better: at least 1200 px wide for food and categories, 1920 px for hero, 600 px for stock.
- The app crops automatically to the shapes below and keeps the most interesting part.

When they're all in place, run `npm run media:import` (or ask Claude to).

## 1. `photos/food/` — dishes (landscape 4:3), 50 photos

| File name | What it should show |
|---|---|
| bhindi | Bhindi (okra) sabzi |
| kobi | Cabbage sabzi |
| capsicum | Capsicum sabzi |
| palak | Palak (spinach) sabzi |
| tindora | Tindora (ivy gourd) sabzi |
| flower | Cauliflower (gobi) sabzi |
| dudhi | Dudhi / lauki (bottle gourd) sabzi |
| tomato-sabzi | Tomato sabzi |
| choli | Choli (chawli / lobia) curry |
| mag | Mag (whole moong) curry |
| chana | Kala chana curry |
| chole | Chole |
| rajma | Rajma |
| vatana | Green peas (vatana) curry |
| chana-dal | Chana dal |
| jamrukh | Jamrukh (guava) sabzi |
| kacha-kela | Raw banana sabzi |
| pakka-kela | Ripe banana sabzi |
| roti | Roti / chapati |
| paratha | Paratha |
| bhakri | Bhakri |
| rice | Steamed rice |
| dal-fry | Dal fry |
| dal-tadka | Dal tadka |
| dal-makhani | Dal makhani |
| paneer-sabzi | Paneer Punjabi sabzi |
| palak-paneer | Palak paneer |
| paneer-paratha | Paneer paratha |
| jeera-rice | Jeera rice |
| pav-bhaji | Pav bhaji |
| pulao | Veg pulao |
| fried-rice | Veg fried rice |
| manchurian | Veg manchurian |
| noodles | Veg hakka noodles |
| pasta | Veg pasta |
| thepla | Thepla |
| poha | Poha |
| sev-tameta | Sev tameta nu shaak |
| gathiya | Gathiya |
| rasam-vada | Rasam vada |
| bread-pakoda | Bread pakoda |
| samosa | Samosa |
| puri-bhaji | Puri with sukhi bhaji |
| khichdi | Khichdi |
| dhokla | Dhokla |
| thali | Gujarati veg thali |
| undhiyu | Undhiyu |
| kadhi | Kadhi |
| idli | Idli |
| dosa | Dosa |

## 2. `photos/categories/` — category fallbacks (landscape 4:3), 7 photos

| File name | What it should show |
|---|---|
| regular-sabzi | Mixed vegetable sabzi |
| kathol | Bowl of mixed beans / pulses curry |
| fruit-sabzi | A fruit-based sabzi |
| accompaniments | Stack or basket of rotis |
| dal | Yellow dal with tadka |
| dinner | Indian vegetarian dinner spread |
| general | Vegetarian snack platter |

## 3. `photos/hero/` — big banners (wide 16:9), 6 photos

Leave some calm space on one side, because text sits on top.

| File name | What it should show |
|---|---|
| thali | A full thali from above |
| spices | Spices in bowls |
| produce | Fresh vegetables |
| tadka | Tadka / cooking in a pan |
| rotis | Rotis being made or served |
| kitchen | Indian home-kitchen scene (no faces) |

## 4. `photos/stock-categories/` — kitchen stock categories (square), 6 photos

| File name | What it should show |
|---|---|
| vegetables | Vegetables and fruits |
| grains | Grains, flour, pulses |
| spices | Masalas and spices |
| oils | Oils and ghee |
| dairy | Milk, curd, paneer |
| essentials | Salt, sugar, tea and other essentials |

## 5. `photos/stock/` — grocery items (square, plain background ideal), 52 photos

potato, tomato, onion, capsicum-raw, cabbage, spinach, cauliflower, okra, bottle-gourd,
ivy-gourd, lemon, banana, raw-banana, guava, rice-grain, atta, besan, semolina, poha-raw,
toor-dal, moong-dal, masoor-dal, urad-dal, chickpeas, kidney-beans, green-peas, mung-beans,
turmeric, chilli-powder, cumin, mustard-seeds, garam-masala, asafoetida, ajwain,
cooking-oil, ghee, coconut-oil, milk, curd, paneer-raw, cheese, butter, cream, salt, sugar,
jaggery, tea, coffee, papad, pickle, dry-fruits, vinegar

(e.g. `photos/stock/potato.jpg`, `photos/stock/toor-dal.jpg`)

## Credits (optional)

If a photo needs attribution, add `photos/credits.csv`:

```
file,author,license,license_url,source_url
food/bhindi.jpg,Jane Doe,Unsplash License,https://unsplash.com/license,https://unsplash.com/photos/abc
```

Photos without a line are listed in Settings → Photo credits as "Provided by the household".
