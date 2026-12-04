export type ChapterId = "shoreline" | "openwater" | "lakebed" | "next";
export type TroutSpecies = "brook" | "brown" | "rainbow" | "lake";

export interface Cta {
  label: string;
  href: string;
  variant: "primary" | "secondary";
}

export interface ChapterCopy {
  id: ChapterId;
  eyebrow: string;
  title: string;
  body: string;
  ctas: Cta[];
  align: "left" | "right";
}

export interface SpeciesInfo {
  id: TroutSpecies;
  name: string;
  scientific: string;
  /** One-line field cue shown in the chapter card. */
  cue: string;
  /** Overall look: shape and base colour. */
  appearance: string;
  /** Identifying markings and coloration. */
  markings: string;
  /** Habitat or behaviour note. */
  habitat: string;
  href: string;
}

export interface MethodLink {
  label: string;
  href: string;
}

export interface DestinationLink {
  label: string;
  description: string;
  href: string;
}

export const site = {
  name: "Trout Eddy",
  tagline: "Trout waters, species and methods — mapped for a day out.",
};

/** Update these paths to match your routes. */
export const links = {
  atlas: "/eddy-atlas",
  species: "/trout-species",
  hatches: "/hatch-library",
  methods: "/fishing-methods",
  setup: "/find-your-setup",
  guides: "/lake-and-water-guides",
  resources: "/fishing-resources",
  shop: "/shop",
};

export const chapters: ChapterCopy[] = [
  {
    id: "shoreline",
    eyebrow: "The Shoreline · Find the water",
    title: "Start with the lake in front of you.",
    body: "Explore trout waters, access points, and the local details that help you plan a day out.",
    ctas: [{ label: "Explore the Eddy Atlas", href: links.atlas, variant: "primary" }],
    align: "left",
  },
  {
    id: "openwater",
    eyebrow: "Open Water · Meet the trout",
    title: "Meet the trout. Understand its water.",
    body: "Learn how trout species, habitat, food, and conditions shape where they hold and how they behave.",
    ctas: [
      { label: "Explore Trout Species", href: links.species, variant: "primary" },
      { label: "Browse the Hatch Library", href: links.hatches, variant: "secondary" },
    ],
    align: "left",
  },
  {
    id: "lakebed",
    eyebrow: "The Lakebed · Choose your approach",
    title: "Choose your approach.",
    body: "Fly, spin, troll, jig, or fish through the ice. Start with the method you enjoy and match your setup to the water.",
    ctas: [
      { label: "Explore Fishing Methods", href: links.methods, variant: "primary" },
      { label: "Find Your Setup", href: links.setup, variant: "secondary" },
    ],
    align: "right",
  },
  {
    id: "next",
    eyebrow: "Back toward the light",
    title: "Your next day on the water starts here.",
    body: "Pick a lake, read the water, and head out prepared.",
    ctas: [],
    align: "left",
  },
];

export const species: SpeciesInfo[] = [
  {
    id: "brook",
    name: "Brook trout",
    scientific: "Salvelinus fontinalis",
    cue: "Olive back, pale wormlike markings, red spots ringed with blue",
    appearance: "A compact char with a dark olive-to-brown back, flanks that warm toward orange near the belly, and a tail that is only slightly forked.",
    markings: "Pale wormlike markings across the back and upper sides; red spots, often ringed with blue, along the flanks; lower fins with a pale leading edge.",
    habitat: "Needs cold, clean, well-oxygenated water. In lakes it keeps to cool shallows, spring inflows and shoreline cover, and moves deeper as the surface warms.",
    href: `${links.species}/brook-trout`,
  },
  {
    id: "brown",
    name: "Brown trout",
    scientific: "Salmo trutta",
    cue: "Golden-brown body, dark spots and orange-red spots, some with pale halos",
    appearance: "A golden-brown or olive body that shades to a creamy-yellow belly, with a squarish tail that carries few or no spots.",
    markings: "Dark spots across the back and sides, mixed with orange or red spots along the flanks. Spots sometimes sit inside pale halos.",
    habitat: "Wary and fond of cover. It holds near rock, timber and drop-offs, and often feeds most actively at dawn, at dusk and after dark.",
    href: `${links.species}/brown-trout`,
  },
  {
    id: "rainbow",
    name: "Rainbow trout",
    scientific: "Oncorhynchus mykiss",
    cue: "Silvery body, pink-to-red side stripe, dark spots over back and tail",
    appearance: "A silvery body with an olive to blue-green back and a pale belly. Lake fish are often brighter and more silver than stream fish.",
    markings: "A pink-to-red stripe along each side, and small dark spots across the back, sides, dorsal fin and tail.",
    habitat: "An active cruiser that often feeds in open water and near the surface on insects, zooplankton and small fish. It favours cool, well-oxygenated water.",
    href: `${links.species}/rainbow-trout`,
  },
  {
    id: "lake",
    name: "Lake trout",
    scientific: "Salvelinus namaycush",
    cue: "Long body, dark back, pale spots over body and fins, forked tail",
    appearance: "The largest of the chars: a long body with a darker grey-green back, a lighter underside and a deeply forked tail.",
    markings: "Pale, irregular spots across the body, head and fins on a darker background, with no red spots.",
    habitat: "A fish of cold, deep water. In summer it holds deep, below the warm surface layer, and comes shallower in spring and autumn when the water is cold.",
    href: `${links.species}/lake-trout`,
  },
];

export const methods: MethodLink[] = [
  { label: "Fly", href: `${links.methods}/fly` },
  { label: "Spin", href: `${links.methods}/spin` },
  { label: "Troll", href: `${links.methods}/troll` },
  { label: "Jig", href: `${links.methods}/jig` },
  { label: "Ice", href: `${links.methods}/ice` },
];

export const destinations: DestinationLink[] = [
  { label: "Eddy Atlas", description: "Trout waters, access points and local details on one map.", href: links.atlas },
  { label: "Lake & water guides", description: "Depth, structure, temperature and seasons, lake by lake.", href: links.guides },
  { label: "Fishing resources", description: "Regulations, hatch charts, knots and how-tos.", href: links.resources },
  { label: "Shop", description: "Flies, lures, line and gear matched to the water.", href: links.shop },
];
