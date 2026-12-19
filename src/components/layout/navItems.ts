import {
  GraduationCap,
  House,
  ListTree,
  Share2,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Accueil', icon: House },
  { to: '/programme', label: 'Programme', icon: ListTree },
  { to: '/entrainement', label: 'Entraînement', icon: GraduationCap },
  { to: '/creer', label: 'Créer & Partager', icon: Share2 },
  { to: '/outils', label: 'Outils', icon: Wrench },
];
