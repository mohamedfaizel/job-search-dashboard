import { Field, Int, ObjectType, registerEnumType } from '@nestjs/graphql';

export enum RewriteActionEnum {
  REWORD = 'REWORD',
  MOVE = 'MOVE',
  CUT = 'CUT',
}
registerEnumType(RewriteActionEnum, {
  name: 'RewriteAction',
  description: 'What one change does: new wording, moved higher up, or left out',
});

@ObjectType('RewriteChange', { description: 'One line the AI would change in your resume' })
export class RewriteChangeModel {
  @Field(() => Int, { description: 'The line it changes, counted from 1' })
  line!: number;

  @Field(() => RewriteActionEnum)
  action!: RewriteActionEnum;

  @Field({ description: 'The line as it is in your master resume' })
  old!: string;

  @Field({ description: 'The new wording (empty for a move or a cut)' })
  text!: string;

  @Field(() => Int, { nullable: true, description: 'A move: the line it now goes before' })
  before!: number | null;

  @Field({ description: 'Why, in a few words' })
  why!: string;

  @Field({ description: 'Kept (ticked). A blocked change is never kept.' })
  keep!: boolean;

  @Field(() => String, {
    nullable: true,
    description: 'Why the fact check stopped it, e.g. a skill you never named',
  })
  blocked!: string | null;

  @Field({ description: 'You wrote this line yourself in the resume preview' })
  mine!: boolean;
}

@ObjectType('RewritePreviewLine', {
  description: 'One line of the resume as saved for the job, for the preview',
})
export class RewritePreviewLineModel {
  @Field(() => Int, { description: 'Its line in your master resume: the line an edit names' })
  line!: number;

  @Field()
  text!: string;

  @Field({ description: 'Reworded or moved by a kept change' })
  changed!: boolean;

  @Field({ description: 'You wrote it yourself' })
  mine!: boolean;
}

@ObjectType('Rewrite', { description: '"Rewrite my resume" for one job: the changes and scores' })
export class RewriteModel {
  @Field(() => [RewriteChangeModel])
  changes!: RewriteChangeModel[];

  @Field(() => Int, { description: 'Kit score of your master resume, before any change' })
  scoreBefore!: number;

  @Field(() => Int, { description: 'Kit score with the kept changes' })
  scoreAfter!: number;

  @Field(() => Int, { description: 'Lines of your resume that stay as they are' })
  unchanged!: number;

  @Field({ description: 'The resume with the kept changes, as saved for this job' })
  text!: string;

  @Field(() => [RewritePreviewLineModel], {
    description: 'The same resume line by line, with the changed lines marked',
  })
  preview!: RewritePreviewLineModel[];
}

@ObjectType('FormAnswer', { description: 'The answer to one question of an application form' })
export class FormAnswerModel {
  @Field()
  question!: string;

  @Field()
  answer!: string;

  @Field({ description: 'PROFILE (your facts, free), SAVED (answered before) or AI' })
  source!: string;
}
