import { Module } from '@nestjs/common';
import { ContactController } from './contact.controller';
import { ContactService } from './contact.service';

/** Contact form of generated sites (step 06, decision `contact-form-action`). */
@Module({
  controllers: [ContactController],
  providers: [ContactService],
})
export class ContactModule {}
