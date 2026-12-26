import type { DocumentStyle, DocumentStyleInput } from '@jobsearch/data';
import {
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
  // The open fonts go by their own names; the template's own, Sans and Serif by yours.
  const fonts = RESUME_FONTS.map((font) => ({
    key: font.id,
    label: font.family ?? t(`fonts.${font.id}`),
  }));
  const options = (templates.data?.resumeTemplates ?? []).map((tpl) => ({
    key: tpl.id,
    label: tpl.name,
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
          {RESUME_SWATCHES.map((swatch) => {
            const on = look.accentColor.toUpperCase() === swatch.hex;
            return (
              <Tip text={t(`colours.${swatch.name}`)}>
                <Pressable
                  key={swatch.hex}
                  accessibilityRole="radio"
                  accessibilityLabel={t(`colours.${swatch.name}`)}
                  accessibilityState={{ checked: on }}
                  onPress={() => {
                    change({ accentColor: swatch.hex });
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
