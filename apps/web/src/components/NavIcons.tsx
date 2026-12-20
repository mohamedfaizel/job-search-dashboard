import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  Briefcase,
  CircleHelp,
  FileText,
  Globe,
  Info,
  ListChecks,
  LogOut,
  PanelRightOpen,
  Plus,
  Settings,
  ShieldCheck,
  Smartphone,
  UserRound,
} from 'lucide-react';
import { Icon, type IconSize } from './Icon';

type NavIconProps = { size?: IconSize; className?: string };

/** Makes a named header or menu icon from a Lucide icon, so call sites keep their short names. */
const navIcon = (glyph: LucideIcon) => {
  const NavIcon = (props: NavIconProps) => <Icon icon={glyph} {...props} />;
  NavIcon.displayName = `${glyph.displayName ?? 'Nav'}Icon`;
  return NavIcon;
};

/** A briefcase: My Jobs. */
export const JobsIcon = navIcon(Briefcase);
/** A list with ticks: Tracker. */
export const TrackerIcon = navIcon(ListChecks);
/** A page with lines: Resume. */
export const ResumeIcon = navIcon(FileText);
/** +: Job Market. */
export const PlusIcon = navIcon(Plus);
export const ProfileIcon = navIcon(UserRound);
export const SettingsIcon = navIcon(Settings);
/** A shield: the Admin page. */
export const AdminIcon = navIcon(ShieldCheck);
/** An open book: All guides. */
export const GuidesIcon = navIcon(BookOpen);
export const LanguageIcon = navIcon(Globe);
export const LogOutIcon = navIcon(LogOut);
/** A phone: Install app. */
export const InstallIcon = navIcon(Smartphone);
/** A ? in a circle: the message window. */
export const HelpIcon = navIcon(CircleHelp);
/** An i in a circle: About us. */
export const InfoIcon = navIcon(Info);
/** A panel opening on the right: the Quick panel. */
export const QuickPanelIcon = navIcon(PanelRightOpen);
