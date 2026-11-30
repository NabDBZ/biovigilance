/**
 * Commentaires des versions (lot M0-31 ; REQ-M0-017, REQ-M0-025) : fils ancrés
 * (`anchor_id` = marque `commentAnchor`), réponses, modification par l'auteur, résolution du fil.
 * Un fil non résolu bloque la soumission en revue (`DocumentLifecycle.submitForReview`).
 * Écritures auditées (`document_comment`, texte traité comme PII : chiffré dans l'audit).
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  Param,
  Patch,
  Post,
  Req,
  type DynamicModule,
} from '@nestjs/common';
import {
  BiovigilError,
  m0Api,
  type AuditService,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import type { DocumentRepository } from '@biovigil/documents/repository';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';

/** Type d'entité auditée d'un commentaire. */
export const COMMENT_ENTITY_TYPE = 'document_comment';
const SERVICE = 'biovigil:api:CommentService';
const COMMENTABLE = ['draft', 'in_review'];

type CommentView = z.infer<typeof m0Api.commentViewSchema>;
type Row = Prisma.DocumentCommentGetPayload<object>;

function view(r: Row): CommentView {
  return {
    id: r.id as UUID,
    documentVersionId: r.documentVersionId as UUID,
    threadId: r.threadId as UUID,
    ...(r.anchorId ? { anchorId: r.anchorId } : {}),
    authorId: r.authorId as UUID,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    ...(r.resolvedAt ? { resolvedAt: r.resolvedAt.toISOString() } : {}),
    ...(r.resolvedBy ? { resolvedBy: r.resolvedBy as UUID } : {}),
  };
}

/** Service des commentaires. */
export class CommentService {
  constructor(
    private readonly deps: {
      db: PrismaClient;
      audit: AuditService;
      repository: DocumentRepository;
      now?: () => Date;
    },
  ) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private async version(ctx: RequestContext, versionId: UUID, edit: boolean) {
    const { version, document } = await this.deps.repository.requireVersion(versionId);
    if (edit) await this.deps.repository.assertEdit(ctx, document);
    else await this.deps.repository.assertRead(ctx, document);
    return version;
  }

  async list(ctx: RequestContext, versionId: UUID): Promise<CommentView[]> {
    await this.version(ctx, versionId, false);
    const rows = await this.deps.db.documentComment.findMany({
      where: { documentVersionId: versionId, deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(view);
  }

  async create(
    ctx: RequestContext,
    versionId: UUID,
    input: z.infer<typeof m0Api.commentBodySchema>,
  ): Promise<CommentView> {
    const version = await this.version(ctx, versionId, true);
    if (!COMMENTABLE.includes(version.status)) {
      throw new BiovigilError('LOCKED', 'core.documents.errors.versionLocked');
    }
    return this.deps.db.$transaction(async (tx) => {
      const tctx = { ...ctx, tx: tx as unknown as TxClient };
      let threadId = input.threadId;
      let anchorId = input.anchorId;
      if (threadId) {
        const root = await tx.documentComment.findFirst({
          where: { documentVersionId: versionId, threadId, deletedAt: null },
          orderBy: { createdAt: 'asc' },
        });
        if (!root) throw new BiovigilError('NOT_FOUND', 'errors.comments.thread_not_found');
        if (root.resolvedAt)
          throw new BiovigilError('INVALID_STATE', 'errors.comments.thread_resolved');
        anchorId = root.anchorId ?? anchorId;
      }
      const id = globalThis.crypto.randomUUID();
      threadId ??= id as UUID;
      const row = await tx.documentComment.create({
        data: {
          id,
          documentVersionId: versionId,
          threadId,
          anchorId: anchorId ?? null,
          authorId: ctx.actor.id,
          body: input.body,
        },
      });
      await this.deps.audit.record(tctx, {
        action: 'create',
        entity: { module: 'm0', type: COMMENT_ENTITY_TYPE, id: row.id as UUID },
        after: { body: row.body, threadId, documentVersionId: versionId },
      });
      return view(row);
    });
  }

  async update(
    ctx: RequestContext,
    versionId: UUID,
    commentId: UUID,
    input: z.infer<typeof m0Api.commentBodySchema>,
  ): Promise<CommentView> {
    await this.version(ctx, versionId, true);
    return this.deps.db.$transaction(async (tx) => {
      const tctx = { ...ctx, tx: tx as unknown as TxClient };
      const row = await tx.documentComment.findFirst({
        where: { id: commentId, documentVersionId: versionId, deletedAt: null },
      });
      if (!row) throw new BiovigilError('NOT_FOUND', 'errors.comments.not_found');
      let out = row;
      if (input.body !== row.body) {
        if (row.authorId !== ctx.actor.id)
          throw new BiovigilError('FORBIDDEN', 'errors.comments.not_author');
        if (row.resolvedAt)
          throw new BiovigilError('INVALID_STATE', 'errors.comments.thread_resolved');
        out = await tx.documentComment.update({
          where: { id: row.id },
          data: { body: input.body },
        });
        await this.deps.audit.record(tctx, {
          action: 'update',
          entity: { module: 'm0', type: COMMENT_ENTITY_TYPE, id: row.id as UUID },
          before: { body: row.body },
          after: { body: input.body },
          reason: 'Modification du commentaire par son auteur',
        });
      }
      if (input.resolved === true && !row.resolvedAt) {
        const at = this.now();
        await tx.documentComment.updateMany({
          where: { documentVersionId: versionId, threadId: row.threadId, resolvedAt: null },
          data: { resolvedAt: at, resolvedBy: ctx.actor.id },
        });
        out = await tx.documentComment.findUniqueOrThrow({ where: { id: row.id } });
        await this.deps.audit.record(tctx, {
          action: 'status_change',
          entity: { module: 'm0', type: COMMENT_ENTITY_TYPE, id: row.threadId as UUID },
          before: { resolved: false },
          after: { resolved: true },
          reason: 'Fil de commentaires résolu',
        });
      } else if (input.resolved === false && row.resolvedAt) {
        throw new BiovigilError('INVALID_STATE', 'errors.comments.reopen_unsupported');
      }
      return view(out);
    });
  }
}

const commentParams = z.object({ id: z.string().uuid(), commentId: z.string().uuid() });

/** Endpoints des commentaires. */
@Controller('api/v1/m0/document-versions')
export class CommentsController {
  constructor(@Inject(SERVICE) private readonly service: CommentService) {}

  @Get(':id/comments')
  @RequirePermission('core.document.read')
  async list(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return this.service.list(toServiceContext(req), id);
  }

  @Post(':id/comments')
  @HttpCode(201)
  @RequirePermission('core.document.edit')
  async create(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return this.service.create(toServiceContext(req), id, m0Api.commentBodySchema.parse(body));
  }

  @Patch(':id/comments/:commentId')
  @RequirePermission('core.document.edit')
  async update(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const p = commentParams.parse(params);
    return this.service.update(
      toServiceContext(req),
      p.id as UUID,
      p.commentId as UUID,
      m0Api.commentBodySchema.parse(body),
    );
  }
}

/** Module Nest des commentaires. */
@Module({})
export class CommentsApiModule {
  static forRoot(deps: {
    db: PrismaClient;
    audit: AuditService;
    repository: DocumentRepository;
    now?: () => Date;
  }): DynamicModule {
    return {
      module: CommentsApiModule,
      controllers: [CommentsController],
      providers: [{ provide: SERVICE, useValue: new CommentService(deps) }],
    };
  }
}
