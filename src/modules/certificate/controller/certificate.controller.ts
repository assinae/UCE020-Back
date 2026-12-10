// src/modules/certificate/certificate.controller.ts
import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  ParseIntPipe,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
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
import { CertificateBundleService } from '../certificate-bundle.service';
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
    private readonly certificateBundleService: CertificateBundleService,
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

  @Get('download-all')
  @ApiOperation({
    summary:
      'Baixar um .zip com todos os certificados assinados do evento, um PDF por pessoa',
  })
  @ApiOkResponse({ description: 'Arquivo .zip com os certificados assinados.' })
  @ApiNotFoundResponse({
    description: 'Evento não encontrado ou sem certificado assinado.',
  })
  @ApiUnauthorizedResponse({ description: 'Token ausente ou inválido' })
  async downloadSignedCertificates(
    @Param('eventoId', ParseIntPipe) eventoId: number,
    @Req() req: RequestWithUser,
    @Res() res: Response,
  ) {
    const { buffer, filename, total } =
      await this.certificateBundleService.buildSignedCertificatesZip(
        eventoId,
        req.user.sub,
      );

    const ascii = filename
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, '');

    // @Res() desliga o ResponseInterceptor de propósito: o envelope
    // { statusCode, data } corromperia o binário do arquivo.
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    );
    res.setHeader('X-Certificates-Count', String(total));
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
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
