import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Bell,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Info,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { Icon, ICON_SIZE, type IconSize } from '../../web/src/components/Icon';
import * as Nav from '../../web/src/components/NavIcons';
import { TipButton } from '../../web/src/components/TipButton';

/** The app's icon style guide: one Lucide set, one line width, four sizes, text colours. */
const meta = {
  title: 'Design/Icons',
  component: Icon,
  args: { icon: Bell, size: 'sm' },
} satisfies Meta<typeof Icon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** 14 in text, 16 in buttons and rows, 20 in the header, 24 in the phone-size tab bar. */
export const Sizes: Story = {
  render: () => (
    <div className="flex items-end gap-6 text-slate-900">
      {(Object.keys(ICON_SIZE) as IconSize[]).map((size) => (
        <div key={size} className="flex flex-col items-center gap-1 text-xs text-slate-600">
          <Icon icon={Bell} size={size} className="text-slate-900" />
          {size} · {ICON_SIZE[size]} px
        </div>
      ))}
    </div>
  ),
};

/** The header and menu icons, on the black bar and on white. */
export const HeaderAndMenu: Story = {
  render: () => (
    <div className="space-y-3">
      <div className="flex gap-3 rounded-md bg-black p-3 text-white">
        {Object.entries(Nav).map(([name, NavIcon]) => (
          <span key={name} title={name}>
            <NavIcon size="md" />
          </span>
        ))}
      </div>
      <div className="flex gap-3 p-3 text-slate-600">
        {Object.entries(Nav).map(([name, NavIcon]) => (
          <span key={name} title={name}>
            <NavIcon />
          </span>
        ))}
      </div>
    </div>
  ),
};

/** Icon buttons: green tick, red X and bin, plain for the rest. Hover for the tooltip. */
export const Buttons: Story = {
  render: () => (
    <div className="flex gap-2 pt-10">
      <TipButton tip="Mark as applied" tone="yes" icon={Check} onClick={() => {}} />
      <TipButton tip="Remove" tone="no" icon={X} onClick={() => {}} />
      <TipButton tip="Delete" tone="no" icon={Trash2} onClick={() => {}} />
      <TipButton tip="Test the key" tone="plain" icon={Play} onClick={() => {}} />
      <TipButton tip="Replace" tone="plain" icon={Pencil} onClick={() => {}} />
      <TipButton tip="Copy" tone="plain" icon={Copy} onClick={() => {}} />
      <TipButton tip="Download" tone="plain" icon={Download} onClick={() => {}} />
      <TipButton tip="Again" tone="plain" icon={RefreshCw} onClick={() => {}} />
      <TipButton tip="Open" tone="plain" icon={ExternalLink} onClick={() => {}} />
    </div>
  ),
};

/** Small icons inside text and chips. */
export const InText: Story = {
  render: () => (
    <p className="flex items-center gap-3 text-sm text-slate-800">
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
        <Icon icon={Check} size="xs" /> Saved
      </span>
      <span className="inline-flex items-center gap-1">
        Not applied <Icon icon={ChevronDown} size="xs" />
      </span>
      <span className="inline-flex items-center gap-1 text-slate-500">
        <Icon icon={Info} size="xs" /> More
      </span>
    </p>
  ),
};
