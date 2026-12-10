// src/modules/certificate/certificate.controller.ts
import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  ParseIntPipe,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOkResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiOperation,
  ApiQuery,
} from '@nestjs/swagger';
import { CertificateService } from '../certificate.service';
import { CertificateMailService } from '../certificate-mail.service';
import type { RequestWithUser } from 'src/common/types/request-with-user.type';
import { JwtAuthGuard } from 'src/modules/auth/jwt/jwt-auth.guard';

@ApiTags('certificate')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('event/:eventoId/certificate')
export class CertificateController {
  constructor(
    private readonly certificateService: CertificateService,
    private readonly certificateMailService: CertificateMailService,
  ) {}

  @Get()
  @ApiOkResponse({ description: 'Lista de certificados do evento' })
  @ApiNotFoundResponse({ description: 'Nenhum certificado encontrado' })
  @ApiUnauthorizedResponse({ description: 'Token ausente ou inválido' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  getCertificatesByEvent(
    @Param('eventoId', ParseIntPipe) eventoId: number,
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 20,
  ) {
    return this.certificateService.getCertificatesByEvent(
      eventoId,
      page,
      limit,
    );
  }

  @Post('send-emails')
  @ApiOperation({
    summary:
      'Enviar por e-mail, aos participantes, o aviso de que o certificado saiu',
  })
  @ApiOkResponse({ description: 'E-mails enviados.' })
  @ApiNotFoundResponse({
    description: 'Evento não encontrado ou sem certificado assinado para enviar.',
  })
  @ApiUnauthorizedResponse({ description: 'Token ausente ou inválido' })
  sendCertificateEmails(
    @Param('eventoId', ParseIntPipe) eventoId: number,
    @Req() req: RequestWithUser,
  ) {
    return this.certificateMailService.sendEventCertificates(
      eventoId,
      req.user.sub,
    );
  }

  @Get('stats')
  @ApiOkResponse({
    description:
      'Resumo de certificados separado por evento e atividade, com totais por status e papel.',
  })
  @ApiUnauthorizedResponse({ description: 'Token ausente ou inválido' })
  getCertificateStatsByEvent(
    @Param('eventoId', ParseIntPipe) eventoId: number,
  ) {
    return this.certificateService.getCertificateStatsByEvent(eventoId);
  }
}
