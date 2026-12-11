# Prompt for Gemini — generate MealMate food photos

**How to use**

- **Best: Gemini CLI with the image-generation extension (Nano Banana).** Open a terminal in the project folder (`/home/ninjatech/Mealmate`), start `gemini`, and paste everything below the line. Gemini CLI can save files straight into `photos/`.
- **Without the CLI:** paste it into the Gemini app, generate in batches, download each image and save it with the file name given in the list.

When all images are saved, run `npm run media:import` (or ask Claude to).

---

You are generating food photography for **MealMate**, a household meal-planning app for a Gujarati Jain vegetarian family. Generate one image per item in the list below and save each one into this project at the exact path given (e.g. `photos/food/bhindi.png`). Work in batches of about 10. After each batch, list the files you saved so I can confirm.

If your image tool saves to its own output folder, move and rename each file to the exact path in the list. Paths are relative to the project root: the folder that contains `package.json`.

## Style (apply to every image)

- Photorealistic, cinematic, editorial food photography, like a premium food magazine or a top food-delivery app. Never cartoon, illustration or 3D render.
- Soft natural window light from one side, gentle shadows, shallow depth of field, rich but true-to-life colour.
- Indian home-style presentation: steel katoris and thalis, handmade ceramic bowls, brass or copper serveware, and simple cotton napkins, on dark slate, dark walnut wood or warm stone surfaces.
- Keep one consistent look across the whole set: warm, appetising, slightly moody, with dark backgrounds and warm highlights.
- Each image shows one clear subject that fills the frame, so it stays recognisable when cropped small.

## Hard rules (never break these)

- **Strictly vegetarian.** No meat, fish, egg or anything that looks like them.
- **Jain-friendly dishes:** no visible onion or garlic in or on any cooked dish. (Raw onion is allowed only in the single stock photo `photos/stock/onion.png`.)
- No people, faces or hands. No text, letters, labels, logos, brand packaging or watermarks.
- No collages or split images; one photograph per file.
- The food must actually be the named Indian dish, cooked authentically.

## Sizes / aspect ratios

| Folder | Aspect ratio | Minimum size |
|---|---|---|
| `photos/food/` | 4:3 landscape | 1600×1200 |
| `photos/categories/` | 4:3 landscape | 1600×1200 |
| `photos/hero/` | 16:9 wide | 1920×1080; keep calm, darker space on the **left third** for headline text |
| `photos/stock-categories/` | 1:1 square | 1024×1024 |
| `photos/stock/` | 1:1 square | 1024×1024; product-style: the raw ingredient in a small bowl or on a plain warm-neutral background, centred |

Save as `.png` (or `.jpg`) with exactly these names.

## 1. `photos/hero/` — 16:9

1. `photos/hero/thali.png`: an overhead Gujarati vegetarian thali on a dark table (sabzi, dal, rotis, rice, kachumber without onion, pickle, papad).
2. `photos/hero/spices.png`: whole and ground Indian spices in small brass bowls (turmeric, red chilli, cumin, mustard seeds, cinnamon, cardamom) on dark slate.
3. `photos/hero/produce.png`: fresh Indian vegetables (okra, ivy gourd, bottle gourd, tomatoes, spinach, capsicum, green chillies, lemons) arranged on dark wood.
4. `photos/hero/tadka.png`: a small iron tadka pan with sizzling ghee, mustard seeds, cumin and curry leaves, with a little smoke.
5. `photos/hero/rotis.png`: soft rotis stacked in a cloth-lined basket with a dab of ghee, rolling pin in the background.
6. `photos/hero/kitchen.png`: a warm Indian home kitchen counter with a pressure cooker, a steel masala dabba and vegetables being prepared. No people.

## 2. `photos/categories/` — 4:3

1. `photos/categories/regular-sabzi.png`: a mixed vegetable dry sabzi in a steel kadai.
2. `photos/categories/kathol.png`: a bowl of mixed whole-legume curry with small bowls of dried pulses around it.
3. `photos/categories/fruit-sabzi.png`: a raw-banana or guava sabzi in a ceramic bowl.
4. `photos/categories/accompaniments.png`: a stack of rotis and parathas with a bowl of steamed rice.
5. `photos/categories/dal.png`: yellow dal with a ghee and cumin tadka on top.
6. `photos/categories/dinner.png`: an evening vegetarian dinner spread (paneer curry, pulao, parathas).
7. `photos/categories/general.png`: a vegetarian snack platter (dhokla, khandvi, sev, green chutney).

## 3. `photos/food/` — 4:3, one dish per image

1. `bhindi.png`: bhindi masala, dry stir-fried okra
2. `kobi.png`: Gujarati cabbage sabzi with peas
3. `capsicum.png`: capsicum (shimla mirch) besan sabzi
4. `palak.png`: dry palak (spinach) sabzi
5. `tindora.png`: tindora (ivy gourd) sabzi
6. `flower.png`: cauliflower (gobi) sabzi without potato
7. `dudhi.png`: dudhi / lauki (bottle gourd) sabzi
8. `tomato-sabzi.png`: Gujarati sweet-sour tomato sabzi
9. `choli.png`: chawli / lobia (black-eyed bean) curry
10. `mag.png`: whole moong (green gram) curry
11. `chana.png`: kala chana curry
12. `chole.png`: chole (chickpea curry), Jain style
13. `rajma.png`: rajma (red kidney bean curry)
14. `vatana.png`: green peas curry (vatana nu shaak)
15. `chana-dal.png`: dry chana dal sabzi
16. `jamrukh.png`: guava (jamrukh) sabzi
17. `kacha-kela.png`: raw banana sabzi
18. `pakka-kela.png`: ripe banana sabzi
19. `roti.png`: soft phulka rotis with ghee
20. `paratha.png`: plain layered paratha
21. `bhakri.png`: Gujarati bhakri flatbread
22. `rice.png`: steamed basmati rice in a bowl
23. `dal-fry.png`: dal fry
24. `dal-tadka.png`: dal tadka
25. `dal-makhani.png`: dal makhani with cream swirl
26. `paneer-sabzi.png`: paneer Punjabi sabzi (paneer in rich tomato gravy)
27. `palak-paneer.png`: palak paneer
28. `paneer-paratha.png`: paneer-stuffed paratha with curd
29. `jeera-rice.png`: jeera rice
30. `pav-bhaji.png`: Jain pav bhaji with buttered pav (no onion)
31. `pulao.png`: vegetable pulao
32. `fried-rice.png`: vegetable fried rice
33. `manchurian.png`: vegetable manchurian in gravy
34. `noodles.png`: vegetable hakka noodles
35. `pasta.png`: Indian-style vegetable pasta in red sauce
36. `thepla.png`: methi thepla with pickle
37. `poha.png`: Gujarati poha (no onion) with sev and lemon
38. `sev-tameta.png`: sev tameta nu shaak
39. `gathiya.png`: Gujarati gathiya snack
40. `rasam-vada.png`: medu vada soaking in rasam
41. `bread-pakoda.png`: bread pakoda with green chutney
42. `samosa.png`: samosas with chutney
43. `puri-bhaji.png`: puris with dry sukhi bhaji
44. `khichdi.png`: moong dal khichdi with ghee
45. `dhokla.png`: khaman dhokla with tempering
46. `thali.png`: a close-up of a Gujarati thali (different angle from the hero)
47. `undhiyu.png`: undhiyu
48. `kadhi.png`: Gujarati kadhi
49. `idli.png`: idli with sambar and coconut chutney
50. `dosa.png`: plain dosa with chutney and sambar

All of these go in `photos/food/` (e.g. `photos/food/bhindi.png`).

## 4. `photos/stock-categories/` — 1:1

1. `vegetables.png`: fresh vegetables and fruits
2. `grains.png`: rice, wheat flour and dals in jars
3. `spices.png`: a steel masala dabba with spices
4. `oils.png`: cooking oil bottle and a jar of ghee
5. `dairy.png`: milk, curd and paneer
6. `essentials.png`: salt, sugar, jaggery and tea

All of these go in `photos/stock-categories/`.

## 5. `photos/stock/` — 1:1, raw ingredients, product style

Save each as `photos/stock/<name>.png`:

potato, tomato, onion, capsicum-raw (green capsicum), cabbage, spinach, cauliflower, okra,
bottle-gourd, ivy-gourd, lemon, banana (ripe), raw-banana (green plantain), guava,
rice-grain (uncooked rice), atta (wheat flour), besan (gram flour), semolina (suji),
poha-raw (flattened rice), toor-dal, moong-dal, masoor-dal, urad-dal, chickpeas,
kidney-beans, green-peas, mung-beans (whole), turmeric (powder), chilli-powder, cumin
(seeds), mustard-seeds, garam-masala, asafoetida (hing), ajwain, cooking-oil, ghee,
coconut-oil, milk, curd, paneer-raw (block of paneer), cheese, butter, cream, salt, sugar,
jaggery, tea (loose leaves), coffee (beans), papad, pickle (mango pickle in a jar, no
label), dry-fruits (almonds, cashews, raisins), vinegar (plain bottle, no label)

## Finish

When everything is saved, list every file under `photos/` and compare it with this list. Report any missing names, and regenerate any image that has text, people, hands, non-vegetarian food, or visible onion/garlic in a cooked dish.

Finally, create `photos/credits.csv` with one line per image:

```
file,author,license,license_url,source_url
food/bhindi.png,AI-generated (Google Gemini),AI-generated,,
```
