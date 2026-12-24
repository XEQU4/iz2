import {
  Building2Icon,
  CodeXmlIcon,
  FileSignatureIcon,
  FlagIcon,
  HouseIcon,
  InfoIcon,
  LayoutDashboardIcon,
  NetworkIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";

export interface NavigationItem {
  path: string;
  name: string;
  icon: LucideIcon;
  staff?: boolean;
  /** Guests reach it another way. */
  member?: boolean;
  /** Served by Django outside the React router. */
  external?: boolean;
}

/** The menu, in order. Names are catalogue keys. */
export const NAVIGATION: { title: string; items: NavigationItem[] }[] = [
  {
    title: "Checks",
    items: [
      { path: "/", name: "Overview", icon: LayoutDashboardIcon },
      { path: "/clusters", name: "Relationship groups", icon: NetworkIcon },
      {
        path: "/clusters/candidates",
        name: "Candidates",
        icon: FlagIcon,
        staff: true,
      },
    ],
  },
  {
    title: "Data",
    items: [
      { path: "/companies", name: "Companies", icon: Building2Icon },
      { path: "/people", name: "People", icon: UsersIcon },
      { path: "/contracts", name: "Contracts", icon: FileSignatureIcon },
    ],
  },
  {
    title: "More",
    items: [
      { path: "/welcome", name: "Home page", icon: HouseIcon, member: true },
      { path: "/about", name: "About", icon: InfoIcon },
      {
        path: "/api/v1/docs/",
        name: "API documentation",
        icon: CodeXmlIcon,
        external: true,
      },
    ],
  },
];

/** The menu item a page belongs to: the longest matching path. */
export function currentItem(pathname: string): NavigationItem | undefined {
  return NAVIGATION.flatMap(({ items }) => items)
    .filter(({ path }) =>
      path === "/"
        ? pathname === "/"
        : pathname === path || pathname.startsWith(path + "/"),
    )
    .sort((a, b) => b.path.length - a.path.length)[0];
}
