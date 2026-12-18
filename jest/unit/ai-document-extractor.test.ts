import { describe, it, expect } from '@jest/globals';
import zlib from 'zlib';
import {
  buildDocumentAnalysisMarkdown,
  detectRequestedAutoActions,
  extractCrmDataFromText,
  hasExtractedCrmData,
  parseAiDocumentResponse,
} from '../../src/utils/crmDocumentExtractor';
import { extractTextFromUploadedDocument } from '../../server/utils/documentTextExtractor';

function buildMinimalDocxBase64(xmlContent: string): string {
  const nameBuf = Buffer.from('word/document.xml', 'utf8');
  const deflated = zlib.deflateRawSync(Buffer.from(xmlContent, 'utf8'));
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0, 6);
  header.writeUInt16LE(8, 8); // deflate
  header.writeUInt16LE(0, 10);
  header.writeUInt16LE(0, 12);
  header.writeUInt32LE(0, 14);
  header.writeUInt32LE(deflated.length, 18);
  header.writeUInt32LE(Buffer.byteLength(xmlContent, 'utf8'), 22);
  header.writeUInt16LE(nameBuf.length, 26);
  header.writeUInt16LE(0, 28);
  return Buffer.concat([header, nameBuf, deflated]).toString('base64');
}

describe('Unit Suite: AI Document / Photo Extraction & Next-Step Actions', () => {
  it('extracts lead, contact, deal, and follow-up task from inquiry email or business card text', () => {
    const raw = [
      'Name: Kiran Deshpande',
      'Title: VP Engineering',
      'Company: Meridian Cloud Systems Pvt Ltd',
      'Email: kiran@meridiancloud.in',
      'Phone: +91 98201 55432',
      'Subject: Enterprise Analytics Proposal',
      'Estimated Budget: ₹12.5 Lakhs',
      'Action Item: Schedule technical demo on 2026-12-20',
    ].join('\n');

    const extracted = extractCrmDataFromText(raw, 'visiting-card.txt');
    expect(extracted.confidence).toBe('High');
    expect(extracted.lead?.name).toBe('Kiran Deshpande');
    expect(extracted.lead?.companyName).toBe('Meridian Cloud Systems Pvt Ltd');
    expect(extracted.lead?.email).toBe('kiran@meridiancloud.in');
    expect(extracted.lead?.phone).toContain('98201');
    expect(extracted.lead?.estimatedValue).toBe(1250000);
    expect(extracted.deal?.stage).toBe('Proposal');
    expect(extracted.deal?.value).toBe(1250000);
    expect(extracted.task?.title).toContain('Schedule technical demo');
  });

  it('extracts batch leads cleanly from uploaded CSV content', () => {
    const csv = [
      'Name,Company,Email,Phone,Title,Estimated Value',
      'Meera Joshi,Apex Robotics,meera@apexrobotics.com,+91 98111 22334,CTO,850000',
      'Vikram Sen,NovaLogistics,vikram@novalogistics.io,+91 98222 33445,Director,420000',
    ].join('\n');

    const extracted = extractCrmDataFromText(csv, 'expo-leads.csv');
    expect(extracted.leadsBatch?.length).toBe(2);
    expect(extracted.leadsBatch?.[0].name).toBe('Meera Joshi');
    expect(extracted.leadsBatch?.[0].estimatedValue).toBe(850000);
    expect(extracted.leadsBatch?.[1].companyName).toBe('NovaLogistics');

    const md = buildDocumentAnalysisMarkdown(extracted, 'expo-leads.csv');
    expect(md).toContain('| Recognized Field | Extracted Value |');
    expect(md).toContain('Detected Batch Records (2)');
  });

  it('parses fenced JSON from LLM Vision output and merges cleanly with baseline extraction', () => {
    const baseline = extractCrmDataFromText('photo note', 'card.jpg', '', 'image');
    const llmReply = [
      'Recognized visiting card for **Aditi Verma** at **Skyline AI**.',
      '',
      '| Field | Value |',
      '| :--- | :--- |',
      '| Name | Aditi Verma |',
      '',
      '```json',
      JSON.stringify({
        documentType: 'Business Card',
        confidence: 'High',
        lead: {
          name: 'Aditi Verma',
          email: 'aditi@skylineai.in',
          phone: '+91 99100 12345',
          companyName: 'Skyline AI',
          title: 'Head of Growth',
          estimatedValue: 600000,
        },
      }),
      '```',
    ].join('\n');

    const parsed = parseAiDocumentResponse(llmReply, baseline);
    expect(parsed.cleanMarkdown).not.toContain('```json');
    expect(parsed.extractedData.lead?.name).toBe('Aditi Verma');
    expect(parsed.extractedData.lead?.email).toBe('aditi@skylineai.in');
    expect(parsed.extractedData.deal?.value).toBe(600000);
  });

  it('strips unclosed fenced JSON, bare JSON objects, and <think> blocks cleanly from chat markdown', () => {
    const baseline = extractCrmDataFromText('note', 'scan.jpg', '', 'image');

    const bareReply = `<think>Extracting entities</think>Extracted contact summary below.\n\n| Field | Value |\n| :--- | :--- |\n| Name | Priya Rao |\n\n{\n  "documentType": "Business Card",\n  "lead": {\n    "name": "Priya Rao",\n    "email": "priya@novagrid.in",\n    "companyName": "NovaGrid",\n  }\n}`;
    const parsedBare = parseAiDocumentResponse(bareReply, baseline);
    expect(parsedBare.cleanMarkdown).not.toContain('"documentType"');
    expect(parsedBare.cleanMarkdown).not.toContain('<think>');
    expect(parsedBare.cleanMarkdown).toContain('| Name | Priya Rao |');
    expect(parsedBare.extractedData.lead?.name).toBe('Priya Rao');
    expect(parsedBare.extractedData.lead?.email).toBe('priya@novagrid.in');

    const unclosedReply = `Summary ready.\n\`\`\`json\n{"documentType":"Quote","lead":{"name":"Rohan Mehta","estimatedValue":900000}`;
    const parsedUnclosed = parseAiDocumentResponse(unclosedReply, baseline);
    expect(parsedUnclosed.cleanMarkdown).toBe('Summary ready.');
    expect(parsedUnclosed.extractedData.lead?.name).toBe('Rohan Mehta');
    expect(parsedUnclosed.extractedData.deal?.value).toBe(900000);
  });

  it('detects auto-execution commands across English and Hinglish prompts', () => {
    expect(detectRequestedAutoActions('Extract this card and create lead and task')).toEqual([
      'lead',
      'task',
    ]);
    expect(detectRequestedAutoActions('Save all details from this photo')).toEqual(['all']);
    expect(detectRequestedAutoActions('Please lead bana do is doc se')).toEqual(['lead']);
    expect(detectRequestedAutoActions('Summarize this proposal')).toEqual([]);
  });

  it('extracts readable XML text from uploaded .docx ZIP buffers on the server', async () => {
    const base64Data = buildMinimalDocxBase64(
      '<w:document><w:body><w:p><w:r><w:t>Client: Orion FinTech</w:t></w:r></w:p><w:p><w:r><w:t>Email: cfo@orionfintech.com</w:t></w:r></w:p></w:body></w:document>'
    );

    const extractedText = await extractTextFromUploadedDocument({
      fileName: 'rfp.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      base64Data,
    });

    expect(extractedText).toContain('Client: Orion FinTech');
    expect(extractedText).toContain('Email: cfo@orionfintech.com');
  });

  it('extracts FlateDecode compressed text from uploaded PDF buffers via pdfjs-dist', async () => {
    const contentStream = zlib.deflateSync(
      Buffer.from(
        'BT /F1 12 Tf 72 720 Td (Name: Siddharth Nair) Tj 0 -18 Td (Company: Zenith Robotics Pvt. Ltd.) Tj 0 -18 Td (Email: siddharth@zenithrobotics.com) Tj ET',
        'ascii'
      )
    );
    const pdfParts: string[] = [];
    const offsets: number[] = [0];
    const addObj = (body: Buffer | string) => {
      offsets.push(Buffer.byteLength(pdfParts.join(''), 'latin1'));
      pdfParts.push(typeof body === 'string' ? body : body.toString('latin1'));
    };

    pdfParts.push('%PDF-1.4\n');
    addObj('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    addObj('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
    addObj('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n');
    addObj('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
    const obj5Header = `5 0 obj\n<< /Length ${contentStream.length} /Filter /FlateDecode >>\nstream\n`;
    const obj5Footer = '\nendstream\nendobj\n';
    addObj(Buffer.concat([Buffer.from(obj5Header, 'latin1'), contentStream, Buffer.from(obj5Footer, 'latin1')]));

    const xrefStart = Buffer.byteLength(pdfParts.join(''), 'latin1');
    const xrefRows = offsets.map((off, idx) =>
      idx === 0 ? '0000000000 65535 f \n' : `${String(off).padStart(10, '0')} 00000 n \n`
    );
    pdfParts.push(`xref\n0 ${offsets.length}\n${xrefRows.join('')}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

    const pdfBase64 = Buffer.from(pdfParts.join(''), 'latin1').toString('base64');
    const text = await extractTextFromUploadedDocument({
      fileName: 'Zenith-Robotics.pdf',
      mimeType: 'application/pdf',
      base64Data: pdfBase64,
    });

    expect(text).toContain('Siddharth Nair');
    expect(text).toContain('Zenith Robotics');
    expect(text).toContain('siddharth@zenithrobotics.com');
  });

  it('returns noCrmData without inventing fields for unrelated docs or empty images', () => {
    const emptyImage = extractCrmDataFromText(
      '',
      'cat-photo.png',
      'Extract CRM lead, contact, and deal details from this photo',
      'image'
    );
    expect(emptyImage.noCrmData).toBe(true);
    expect(hasExtractedCrmData(emptyImage)).toBe(false);
    expect(emptyImage.lead).toBeNull();
    expect(emptyImage.contact).toBeNull();
    expect(emptyImage.deal).toBeNull();
    expect(emptyImage.task).toBeNull();
    expect(buildDocumentAnalysisMarkdown(emptyImage, 'cat-photo.png', 'INR', 'en')).toContain(
      'No CRM-related data could be fetched or extracted'
    );

    const unrelatedText = extractCrmDataFromText(
      'A sunny afternoon walk through the botanical garden with tall green trees.',
      'journal.txt',
      'Extract CRM fields',
      'document'
    );
    expect(unrelatedText.noCrmData).toBe(true);
    expect(hasExtractedCrmData(unrelatedText)).toBe(false);
    expect(unrelatedText.lead).toBeNull();
    expect(unrelatedText.deal).toBeNull();
    expect(unrelatedText.task).toBeNull();

    const aiNoData = parseAiDocumentResponse(
      `No CRM-related data could be fetched or extracted from this image.\n\`\`\`json\n{"noCrmData":true,"lead":null,"contact":null,"deal":null,"task":null}\n\`\`\``,
      emptyImage
    );
    expect(aiNoData.extractedData.noCrmData).toBe(true);
    expect(hasExtractedCrmData(aiNoData.extractedData)).toBe(false);
  });

  it('keeps missing optional fields strictly null when only partial CRM fields are present', () => {
    const partial = extractCrmDataFromText(
      'Name: Riya Sharma\nEmail: riya@northstar.io',
      'partial.txt',
      '',
      'document'
    );

    expect(hasExtractedCrmData(partial)).toBe(true);
    expect(partial.noCrmData).toBe(false);
    expect(partial.lead?.name).toBe('Riya Sharma');
    expect(partial.lead?.email).toBe('riya@northstar.io');
    expect(partial.lead?.phone).toBeNull();
    expect(partial.lead?.companyName).toBeNull();
    expect(partial.lead?.title).toBeNull();
    expect(partial.lead?.estimatedValue).toBeNull();
    expect(partial.contact?.name).toBe('Riya Sharma');
    expect(partial.contact?.companyName).toBeNull();
    expect(partial.deal).toBeNull();
    expect(partial.task).toBeNull();

    const markdown = buildDocumentAnalysisMarkdown(partial, 'partial.txt', 'INR', 'en');
    expect(markdown).toContain('`null`');
    expect(markdown).not.toContain('250000');
    expect(markdown).not.toContain('Organization');
  });
});
