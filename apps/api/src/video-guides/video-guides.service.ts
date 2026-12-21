import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { apiError } from '../common/api-error';
import { VideoLanguage } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  AddVideoGuideInput,
  UpdateVideoGuideInput,
  VideoGuideModel,
} from './video-guide.model';
import { MAX_TITLE, MAX_VIDEOS } from './video-guide.model';
import { youtubeId, youtubeTitle } from './youtube';

const SELECT = { id: true, youtubeId: true, title: true, language: true, visible: true } as const;
const ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];

/**
 * The "See how it works" video list on About us. Admins paste YouTube links on Admin › Videos;
 * everyone (visitors too) reads the shown videos in their page language.
 */
@Injectable()
export class VideoGuidesService {
  /** Reads a title from YouTube. A field so unit tests can swap it. */
  readTitle: (id: string) => Promise<string | null> = (id) => youtubeTitle(id);

  constructor(private readonly prisma: PrismaService) {}

  /** Shown videos for one page language, in the admins' order. */
  list(locale: string): Promise<VideoGuideModel[]> {
    const own = locale === 'de' ? VideoLanguage.DE : VideoLanguage.EN;
    return this.prisma.videoGuide.findMany({
      where: { visible: true, language: { in: [VideoLanguage.ALL, own] } },
      orderBy: ORDER,
      select: SELECT,
    });
  }

  /** Every video, hidden ones too (Admin › Videos). */
  all(): Promise<VideoGuideModel[]> {
    return this.prisma.videoGuide.findMany({ orderBy: ORDER, select: SELECT });
  }

  /** Adds a link at the end of the list. An empty title is read from YouTube. */
  async add(input: AddVideoGuideInput): Promise<VideoGuideModel> {
    const id = youtubeId(input.url);
    if (!id) {
      throw apiError(BadRequestException, 'VIDEO_LINK', 'Paste a YouTube video link');
    }
    const count = await this.prisma.videoGuide.count();
    if (count >= MAX_VIDEOS) {
      throw apiError(
        BadRequestException,
        'VIDEO_LIST_FULL',
        `The list holds ${String(MAX_VIDEOS)} videos`,
        { max: MAX_VIDEOS },
      );
    }
    if (await this.prisma.videoGuide.findUnique({ where: { youtubeId: id } })) {
      throw apiError(BadRequestException, 'VIDEO_EXISTS', 'This video is already in the list');
    }
    const title = input.title?.trim() || (await this.readTitle(id))?.slice(0, MAX_TITLE);
    if (!title) {
      throw apiError(
        BadRequestException,
        'VIDEO_TITLE',
        'YouTube did not give a title. Type one in',
      );
    }
    const last = await this.prisma.videoGuide.aggregate({ _max: { position: true } });
    return this.prisma.videoGuide.create({
      data: {
        youtubeId: id,
        title,
        language: input.language,
        position: (last._max.position ?? -1) + 1,
      },
      select: SELECT,
    });
  }

  /** Changes the title, language or whether it shows. */
  async update(input: UpdateVideoGuideInput): Promise<VideoGuideModel> {
    await this.find(input.id);
    const title = input.title?.trim();
    if (input.title !== undefined && !title) {
      throw apiError(BadRequestException, 'VIDEO_TITLE', 'A video needs a title');
    }
    return this.prisma.videoGuide.update({
      where: { id: input.id },
      data: {
        ...(title ? { title } : {}),
        ...(input.language ? { language: input.language } : {}),
        ...(input.visible === undefined ? {} : { visible: input.visible }),
      },
      select: SELECT,
    });
  }

  /** Deletes one video from the list. Returns its id. */
  async remove(id: number): Promise<number> {
    await this.find(id);
    await this.prisma.videoGuide.delete({ where: { id } });
    return id;
  }

  /** Saves a new order. The ids must be exactly the videos in the list, each once. */
  async order(ids: number[]): Promise<VideoGuideModel[]> {
    const rows = await this.prisma.videoGuide.findMany({ select: { id: true } });
    const known = new Set(rows.map((r) => r.id));
    const same =
      ids.length === known.size &&
      new Set(ids).size === ids.length &&
      ids.every((i) => known.has(i));
    if (!same) {
      throw apiError(
        BadRequestException,
        'VIDEO_ORDER',
        'The list changed. Reload the page and try again',
      );
    }
    await this.prisma.$transaction(
      ids.map((id, position) =>
        this.prisma.videoGuide.update({ where: { id }, data: { position } }),
      ),
    );
    return this.all();
  }

  private async find(id: number): Promise<void> {
    const found = await this.prisma.videoGuide.findUnique({ where: { id }, select: { id: true } });
    if (!found) throw apiError(NotFoundException, 'VIDEO_NOT_FOUND', 'This video is gone');
  }
}
