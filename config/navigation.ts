import {
  BookUser,
  Calculator,
  ChartNoAxesCombined,
  FileClock,
  FolderClock,
  LayoutDashboard,
  Package,
  PackagePlus,
  RotateCcw,
  Scissors,
  ScrollText,
  Settings,
  Shield,
  Shirt,
  UserRound,
  UsersRound,
  Wallet,
  Warehouse,
} from "lucide-react";

import type { NavGroup } from "@/types/navigation";

export const navigation: NavGroup[] = [
  {
    title: "Overview",
    items: [
      {
        title: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
        permission: "dashboard.view",
        exact: true,
      },
    ],
  },
  {
    title: "Fabric",
    items: [
      {
        title: "Purchase / Inward",
        href: "/fabric/purchases",
        icon: PackagePlus,
        permission: "fabric.view",
      },
      {
        title: "Stock & Ledger",
        href: "/fabric/ledger",
        icon: ScrollText,
        permission: "fabric.view",
      },
    ],
  },
  {
    title: "Production",
    items: [
      {
        title: "Cutting",
        href: "/cutting",
        icon: Scissors,
        permission: "production.view",
      },
      {
        title: "Stitching",
        href: "/stitching",
        icon: Shirt,
        permission: "stitching.view",
      },
      {
        title: "Rework & Reject",
        href: "/rework",
        icon: RotateCcw,
        permission: "stitching.view",
      },
      {
        title: "Packing",
        href: "/packing",
        icon: Package,
        permission: "packing.view",
      },
      {
        title: "Godown",
        href: "/godown",
        icon: Warehouse,
        permission: "godown.view",
      },
    ],
  },
  {
    title: "Workers",
    items: [
      {
        title: "Staff & Karigar",
        href: "/karigar",
        icon: UserRound,
        exact: true,
        permission: "karigar.view",
      },
      {
        title: "Teams",
        href: "/teams",
        icon: UsersRound,
        permission: "karigar.view",
      },
      {
        title: "Payments",
        href: "/karigar/payments",
        icon: Wallet,
        permission: "payments.view",
      },
      {
        title: "Cutting pay",
        href: "/karigar/cutting-pay",
        icon: Scissors,
        permission: "payments.view",
      },
      {
        title: "My Ledger",
        href: "/my-ledger",
        icon: BookUser,
        linkedPersonOnly: true,
      },
    ],
  },
  {
    title: "Management",
    items: [
      {
        title: "Costing",
        href: "/costing",
        icon: Calculator,
        permission: "costing.view",
      },
      {
        title: "Seasons",
        href: "/seasons",
        icon: FolderClock,
        permission: "seasons.view",
      },
      {
        title: "Reports",
        href: "/reports",
        icon: ChartNoAxesCombined,
        permission: "reports.view",
      },
      {
        title: "Roles & Permissions",
        href: "/roles",
        icon: Shield,
        permission: "users.view",
      },
      {
        title: "Audit Log",
        href: "/audit-log",
        icon: FileClock,
        permission: "audit.view",
      },
      {
        title: "Settings",
        href: "/settings",
        icon: Settings,
        permission: "settings.manage",
      },
    ],
  },
];
