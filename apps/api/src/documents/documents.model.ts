import { Field, Float, InputType, Int, ObjectType } from '@nestjs/graphql';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  BULLET_CHOICES,
  DATES_CHOICES,
  FONTS,
  HEADING_CHOICES,
  LAYOUT_LIMITS,
  LETTER_LAYOUTS,
  MY_DESIGN,
  MY_RESUME,
  MY_WORD_FILE,
  RESUME_TEMPLATES,
  SKILLS_STYLES,
} from './templates';

@ObjectType('MyDesign', {
  description:
    'The look of your own resume, as settings: typeset in LaTeX as the template "design"',
})
export class MyDesignModel {
  @Field({ description: 'sans, serif or latin' })
  font!: string;

  @Field({ description: 'Six hex digits' })
  accent!: string;

  @Field({ description: 'normal, large or huge' })
  nameSize!: string;

  @Field({ description: 'bold, caps, smallcaps or plain' })
  nameStyle!: string;

  @Field({ description: 'accent or black' })
  nameColour!: string;

  @Field({ description: 'left or centre' })
  align!: string;

  @Field({ description: 'rule, bar or plain' })
  headingStyle!: string;

  @Field({ description: 'normal or upper' })
  headingCase!: string;

  @Field({ description: 'accent or black' })
  headingColour!: string;

  @Field({ description: 'right or below' })
  dates!: string;

  @Field()
  companyFirst!: boolean;

  @Field({ description: 'normal or compact' })
  density!: string;

  @Field()
  skillsFirst!: boolean;

  @Field()
  photo!: boolean;

  @Field({ description: 'Your resume has two columns; My design always uses one' })
  twoColumns!: boolean;

  @Field(() => String, {
    nullable: true,
    description: 'The font your resume file uses, as read from it, e.g. "Arial"',
  })
  fontName!: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'The open font of the same family that the PDFs use (a FONTS id), else null',
  })
  fontId!: string | null;
}

@ObjectType('DocumentStyle', {
  description: 'How your resume and cover letter PDFs look',
})
export class DocumentStyleModel {
  @Field({
    description:
      'A template id from documentTemplates: "resume" (My resume, the default) or a built-in one',
  })
  resumeTemplate!: string;

  @Field({ description: 'auto (DIN 5008 for German letters), din or modern' })
  coverLetterLayout!: string;

  @Field({ description: 'Six hex digits, e.g. "1F4E79"' })
  accentColor!: string;

  @Field({ description: 'auto (the template’s own), sans, serif or a font id (see FONTS)' })
  font!: string;

  @Field({ description: 'You saved a design once: it is your default for every kit' })
  picked!: boolean;

  @Field()
  showPhoto!: boolean;

  @Field({ description: 'A photo is uploaded (GET /documents/photo shows it)' })
  hasPhoto!: boolean;

  @Field(() => MyDesignModel, { nullable: true, description: 'Null until you save one' })
  myDesign!: MyDesignModel | null;

  @Field(() => Float, {
    nullable: true,
    description: 'Resume body text in points (9 to 12); null is the template’s own',
  })
  fontSize!: number | null;

  @Field(() => Int, {
    nullable: true,
    description: 'Resume page margins in mm (10 to 25); null is the template’s own',
  })
  margin!: number | null;

  @Field(() => Float, { description: 'Resume line spacing, 1 to 1.4 (1 is the template’s own)' })
  lineSpacing!: number;

  @Field({ description: 'Less space between jobs, bullets and sections' })
  compact!: boolean;

  @Field({ description: 'Skills lines: index, lines or plain' })
  skillsStyle!: string;

  @Field({ description: 'The label of a skills line in bold' })
  skillsBold!: boolean;

  @Field({ description: 'Section titles: auto, rule, bold or bar' })
  headingStyle!: string;

  @Field({ description: 'Dates of a job: auto, right or below' })
  datesSide!: string;

  @Field({ description: 'Bullet shape: dot, dash or none' })
  bulletStyle!: string;
}

@InputType()
export class DocumentStyleInput {
  @Field()
  @IsIn([MY_RESUME.id, ...RESUME_TEMPLATES.map((t) => t.id), MY_DESIGN.id, MY_WORD_FILE.id], {
    message: 'Pick a resume template from the list',
  })
  resumeTemplate!: string;

  @Field()
  @IsIn(LETTER_LAYOUTS.map((l) => l.id), { message: 'Pick a cover letter layout from the list' })
  coverLetterLayout!: string;

  @Field()
  @IsString()
  @Matches(/^#?[0-9a-fA-F]{6}$/, { message: 'The colour is six hex digits, like #1F4E79' })
  accentColor!: string;

  @Field(() => String, {
    nullable: true,
    description: 'My design’s own colour; left out, it stays as saved',
  })
  @IsOptional()
  @IsString()
  @Matches(/^#?[0-9a-fA-F]{6}$/, { message: 'The colour is six hex digits, like #1F4E79' })
  designAccent?: string | null;

  @Field()
  @IsIn([...FONTS], { message: 'Pick a font from the list' })
  font!: string;

  @Field()
  @IsBoolean()
  showPhoto!: boolean;

  // The Look tab's sliders. Left out, they stay as saved; null goes back to the template's own.
  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber({}, { message: 'The text size is a number of points' })
  @Min(LAYOUT_LIMITS.fontSize.min)
  @Max(LAYOUT_LIMITS.fontSize.max)
  fontSize?: number | null;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsNumber({}, { message: 'The margins are a number of millimetres' })
  @Min(LAYOUT_LIMITS.margin.min)
  @Max(LAYOUT_LIMITS.margin.max)
  margin?: number | null;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber({}, { message: 'The line spacing is a number' })
  @Min(LAYOUT_LIMITS.lineSpacing.min)
  @Max(LAYOUT_LIMITS.lineSpacing.max)
  lineSpacing?: number | null;

  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  compact?: boolean | null;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn([...SKILLS_STYLES], { message: 'Skills are index, lines or plain' })
  skillsStyle?: string | null;

  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  skillsBold?: boolean | null;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn([...HEADING_CHOICES], { message: 'Titles are auto, rule, bold or bar' })
  headingStyle?: string | null;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn([...DATES_CHOICES], { message: 'Dates are auto, right or below' })
  datesSide?: string | null;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn([...BULLET_CHOICES], { message: 'Bullets are dot, dash or none' })
  bulletStyle?: string | null;
}

@ObjectType('DocumentTemplate')
export class DocumentTemplateModel {
  @Field()
  id!: string;

  @Field()
  name!: string;

  @Field()
  description!: string;

  @Field(() => Float, {
    nullable: true,
    description: 'Its own text size in points (built-in resume templates only)',
  })
  fontSize?: number | null;

  @Field(() => Int, {
    nullable: true,
    description: 'Its own side margin in mm (built-in resume templates only)',
  })
  margin?: number | null;

  @Field(() => String, {
    nullable: true,
    description:
      'The type it uses when Type is "auto", e.g. "Heros"; null for your Word file (its own fonts)',
  })
  fontName?: string | null;

  @Field({
    defaultValue: true,
    description: 'False for My resume when there is no resume file to take the look from',
  })
  available?: boolean;
}

@ObjectType('MyResumeLook', {
  description: 'Where "My resume" takes its look from',
})
export class MyResumeLookModel {
  @Field({
    description:
      'word (your Word file is the template), pdf (the look was read from your PDF), unreadable (a PDF with no text to read) or none (no resume file)',
  })
  source!: string;

  @Field(() => String, { nullable: true })
  fileName!: string | null;
}

@ObjectType('WordTemplate', {
  description: 'A master resume you uploaded as Word (.docx), and whether it works as a template',
})
export class WordTemplateModel {
  @Field({ description: 'The language of that resume (ISO 639-1)' })
  language!: string;

  @Field()
  fileName!: string;

  @Field({ description: 'Its section headings were found, so it can be filled in' })
  usable!: boolean;

  @Field(() => [String], { description: 'The section headings found, in order' })
  sections!: string[];

  @Field(() => [String], { description: 'What won’t carry over, in plain words' })
  warnings!: string[];
}

@ObjectType('DocumentTemplates', {
  description: 'The templates to choose from, and whether the PDF renderer is running',
})
export class DocumentTemplatesModel {
  @Field(() => [DocumentTemplateModel])
  resumeTemplates!: DocumentTemplateModel[];

  @Field(() => [DocumentTemplateModel])
  coverLetterLayouts!: DocumentTemplateModel[];

  @Field(() => MyResumeLookModel)
  myResume!: MyResumeLookModel;

  @Field(() => WordTemplateModel, {
    nullable: true,
    description: 'Your own Word file: the template "mine". Null without a .docx master resume',
  })
  wordTemplate!: WordTemplateModel | null;

  @Field({
    description:
      'Paste into Claude with your resume file attached: its JSON reply becomes My design',
  })
  designPrompt!: string;

  @Field({ description: 'False when PDF_RENDERER_URL is empty in .env' })
  rendererConfigured!: boolean;

  @Field({
    description: 'The pdf-renderer container answers. Without it, PDFs are plain, not templated',
  })
  rendererAvailable!: boolean;
}
