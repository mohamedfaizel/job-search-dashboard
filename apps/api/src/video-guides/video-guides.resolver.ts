import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Public, Roles } from '../auth/auth.decorators';
import {
  AddVideoGuideInput,
  OrderVideoGuidesInput,
  UpdateVideoGuideInput,
  VideoGuideModel,
  VideoGuidesFilter,
} from './video-guide.model';
import { VideoGuidesService } from './video-guides.service';

/** About us › See how it works. Open to visitors too, because it helps them decide. */
@Resolver()
export class VideoGuidesResolver {
  constructor(private readonly service: VideoGuidesService) {}

  @Public()
  @Query(() => [VideoGuideModel], {
    description: 'Shown video guides for a page language, in order',
  })
  videoGuides(@Args('filter') filter: VideoGuidesFilter): Promise<VideoGuideModel[]> {
    return this.service.list(filter.locale);
  }
}

/** Admin › Videos: add, hide, rename, reorder and delete video guides. */
@Roles('ADMIN')
@Resolver()
export class AdminVideoGuidesResolver {
  constructor(private readonly service: VideoGuidesService) {}

  @Query(() => [VideoGuideModel], { description: 'Every video guide, hidden too (admins only)' })
  adminVideoGuides(): Promise<VideoGuideModel[]> {
    return this.service.all();
  }

  @Mutation(() => VideoGuideModel, { description: 'Adds a YouTube link (admins only)' })
  addVideoGuide(@Args('input') input: AddVideoGuideInput): Promise<VideoGuideModel> {
    return this.service.add(input);
  }

  @Mutation(() => VideoGuideModel, { description: 'Changes one video guide (admins only)' })
  updateVideoGuide(@Args('input') input: UpdateVideoGuideInput): Promise<VideoGuideModel> {
    return this.service.update(input);
  }

  @Mutation(() => Int, { description: 'Deletes one video guide. Returns its id (admins only)' })
  deleteVideoGuide(@Args('id', { type: () => Int }) id: number): Promise<number> {
    return this.service.remove(id);
  }

  @Mutation(() => [VideoGuideModel], { description: 'Saves a new order (admins only)' })
  orderVideoGuides(@Args('input') input: OrderVideoGuidesInput): Promise<VideoGuideModel[]> {
    return this.service.order(input.ids);
  }
}
