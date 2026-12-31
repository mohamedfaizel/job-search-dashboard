import type {
  DocumentStyle,
  DocumentStyleInput,
  DocumentTemplate,
  DocumentTemplates,
  MyDesign,
} from '@jobsearch/data';
import {
  MY_RESUME_ID,
  RESUME_FONTS,
  RESUME_SWATCHES,
  resumeBuildPdfUrl,
  styleInputOf,
  useDocumentStyle,
  useDocumentTemplates,
  useUpdateDocumentStyle,
} from '@jobsearch/data';
import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { ChoiceChips } from '../ChoiceChips';
import { Icon } from '../Icon';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { MenuPicker } from '../ui/MenuPicker';
import { PdfPreview } from '../ui/PdfPreview';
import { Tip } from '../ui/Tip';

/** Text size in points; null is the template's own. */
const SIZES = [null, 9, 10, 11, 12] as const;

/** My resume as the look read from your PDF (or the older "My design"): it has its own colour. */
const usesDesign = (id: string, data: DocumentTemplates | undefined) =>
  id === 'design' || (id === MY_RESUME_ID && data?.myResume.source === 'pdf');

/** What "auto" means for a template: "As in my resume · Lato" or "Same as template · Heros". */
function autoFontLabel(
  t: ReturnType<typeof useTranslations<'Resume.look'>>,
  template: DocumentTemplate | undefined,
  design: MyDesign | null,
): string {
  const font = template?.fontName ?? '';
  if (template?.id !== MY_RESUME_ID) return t('fontAsTemplate', { font });
  if (!font) return t('fontAsResumeWord');
  const like = design?.fontName && design.fontName !== font ? design.fontName : null;
  return t('fontAsResume', { font: like ? t('fontLike', { font, like }) : font });
}

/** Template, colour, font and size, each saved at once, and the PDF they make. */
function LookEditor({ saved, language }: { saved: DocumentStyle; language: string }) {
  const t = useTranslations('Resume.look');
  const errorText = useErrorText();
  const templates = useDocumentTemplates();
  const update = useUpdateDocumentStyle();
  const [look, setLook] = useState<DocumentStyleInput>(() => styleInputOf(saved));
  const [version, setVersion] = useState(0);
  const change = (patch: Partial<DocumentStyleInput>) => {
    const next = { ...look, ...patch };
    setLook(next);
    update.mutate(next, {
      onSuccess: () => {
        setVersion((v) => v + 1);
      },
    });
  };
  const data = templates.data;
  const chosen = data?.resumeTemplates.find((tpl) => tpl.id === look.resumeTemplate);
  // With My resume chosen, the colour buttons change its own colour; its colour comes first.
  const ownDesign = usesDesign(look.resumeTemplate, data) && look.designAccent != null;
  const colour = (
    ownDesign ? (look.designAccent ?? look.accentColor) : look.accentColor
  ).toUpperCase();
  const [resumeColour] = useState(() => saved.myDesign?.accent.toUpperCase() ?? null);
  const swatches = [
    ...(ownDesign && resumeColour ? [{ hex: resumeColour, label: t('fromResume') }] : []),
    ...RESUME_SWATCHES.filter((sw) => !ownDesign || sw.hex !== resumeColour).map((sw) => ({
      hex: sw.hex,
      label: t(`colours.${sw.name}`),
    })),
  ];
  // The open fonts go by their own names; "auto" says which type the template uses. Sans and
  // Serif are the same as a template's own, so they show only when one of them is saved.
  const fonts = RESUME_FONTS.filter(
    (font) => !(font.id === 'sans' || font.id === 'serif') || font.id === look.font,
  ).map((font) => ({
    key: font.id,
    label:
      font.id === 'auto'
        ? autoFontLabel(t, chosen, saved.myDesign)
        : (font.family ?? t(`fonts.${font.id as 'sans' | 'serif'}`)),
  }));
  // My resume first, then the built-in templates by their own names.
  const options = (data?.resumeTemplates ?? []).map((tpl) => ({
    key: tpl.id,
    label: tpl.id === MY_RESUME_ID ? t('myResumeDefault') : tpl.name,
  }));
  return (
    <>
      <Card title={t('title')}>
        {options.length > 0 ? (
          <MenuPicker
            title={t('template')}
            tip={t('templateTip')}
            value={look.resumeTemplate}
            options={options}
            onChange={(resumeTemplate) => {
              change({ resumeTemplate });
            }}
          />
        ) : (
          <TabState error={templates.error} loadingLabel={t('loading')} />
        )}
        <Text style={s.label}>{t('colour')}</Text>
        <View style={styles.swatches} accessibilityRole="radiogroup">
          {swatches.map((swatch) => {
            const on = colour === swatch.hex;
            return (
              <Tip text={swatch.label} key={swatch.hex}>
                <Pressable
                  accessibilityRole="radio"
                  accessibilityLabel={swatch.label}
                  accessibilityState={{ checked: on }}
                  onPress={() => {
                    change(ownDesign ? { designAccent: swatch.hex } : { accentColor: swatch.hex });
                  }}
                  style={[styles.swatch, { backgroundColor: `#${swatch.hex}` }, on && styles.on]}
                >
                  {on && <Icon icon={Check} size="sm" color={colors.white} />}
                </Pressable>
              </Tip>
            );
          })}
        </View>
        <Text style={s.label}>{t('font')}</Text>
        <MenuPicker
          title={t('font')}
          tip={t('fontTip')}
          value={look.font}
          options={fonts}
          onChange={(font) => {
            change({ font });
          }}
        />
        <Text style={s.label}>{t('size')}</Text>
        <ChoiceChips
          options={SIZES}
          value={look.fontSize as (typeof SIZES)[number]}
          label={(size) => (size === null ? t('sizeOwn') : t('sizePt', { size }))}
          onPick={(fontSize) => {
            change({ fontSize });
          }}
        />
        {update.isPending && <Text style={s.muted}>{t('saving')}</Text>}
        {update.isError && (
          <Text accessibilityRole="alert" style={s.error}>
            {errorText(update.error)}
          </Text>
        )}
        <Text style={s.muted}>{t('moreOnWeb')}</Text>
      </Card>
      <Card title={t('preview')}>
        <PdfPreview
          url={resumeBuildPdfUrl(language)}
          name="resume.pdf"
          version={String(version)}
          title={t('preview')}
        />
      </Card>
    </>
  );
}

/**
 * Resume › Look: pick the template, colour, font and size; the PDF below shows the result live
 * (page 1, swipe for page 2, Full screen to zoom). The same PDF the website makes.
 */
export function ResumeLook({ language }: { language: string }) {
  const t = useTranslations('Resume.look');
  const style = useDocumentStyle();
  if (!style.data) return <TabState error={style.error} loadingLabel={t('loading')} />;
  return <LookEditor saved={style.data} language={language} />;
}

const styles = StyleSheet.create({
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  on: { borderWidth: 3, borderColor: colors.gold },
});
