// src/modules/certificate/certificate.module.ts
import { Module } from '@nestjs/common';
import { CertificateService } from './certificate.service';
import { CertificateMailService } from './certificate-mail.service';
import { CertificateBundleService } from './certificate-bundle.service';
import { AuthModule } from '../auth/auth.module';
import { EmailModule } from '../email/email.module';
import { CertificateRepository } from './repository/certificate.respository';
import { CertificateMeController } from './controller/certificate-me.controller';
import { CertificateController } from './controller/certificate.controller';
import { CertificateGuestController } from './controller/certificate-guest.controller';
import { CertificateParticipantController } from './controller/certificate-participant.controller';
import { CertificatePdfController } from './controller/certificate-pdf.controller';
import { CertificateActivityParticipantController } from './controller/certificate-activity-participant.controller';
import { CertificateDetailController } from './controller/certificate-detail.controller';
import { CertificatePdfService } from './certificate-pdf.service';
import { CertificateSignatureService } from './signature/certificate-signature.service';
import { CertificateSignatureController } from './signature/certificate-signature.controller';
import { CertificateVerificationController } from './signature/certificate-verification.controller';

@Module({
  imports: [AuthModule, EmailModule],
  // A ordem importa: rotas mais específicas primeiro. CertificateMeController
  // (`certificate/me`) e CertificatePdfController (`certificate/:id/pdf`) ficam
  // antes de CertificateDetailController (`certificate/:id`) para não serem
  // capturados como um id.
  controllers: [
    CertificateController,
    CertificateGuestController,
    CertificateParticipantController,
    CertificateActivityParticipantController,
    CertificateMeController,
    CertificatePdfController,
    CertificateDetailController,
    CertificateSignatureController,
    CertificateVerificationController,
  ],
  providers: [
    CertificateService,
    CertificateMailService,
    CertificateBundleService,
    CertificatePdfService,
    CertificateRepository,
    CertificateSignatureService,
  ],
})
export class CertificateModule {}
