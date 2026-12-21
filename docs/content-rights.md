# Content rights workflow / إدارة حقوق المحتوى

The offline tools were adopted from the rights-resolution work. They do not infer licenses or publish content. The three initial technical pages are candidates awaiting owner confirmation, not assertions of authorship. Three policy texts are recorded with their release-scoped owner approval.

## New material

1. Record the exact file SHA-256, source, rights holder where known, evidence, permitted actions, territory, expiry and attribution. Copy intake-template.json to a local working file. Run python -B scripts/rights/intake.py path-to-item.json from the project root.
2. Review evidence manually. Use python -B scripts/rights/rights.py record --help for the approval command. --attest records a human decision. Store private evidence outside Git, or in the ignored scripts/rights/private-evidence/ directory. Do not commit personal correspondence or credentials. Record a non-sensitive evidence reference.
3. Declare each new original text, factual summary or policy page in scripts/rights/publication-plan.json using its record ID and exact public/ path, action (display or host), purpose, territory, and boolean conditions_met and attribution_met. Approvals are bound to the reviewed record and file hash. Run python -B scripts/rights/check_publication.py and python -B -m unittest discover -s scripts/rights.
4. Predeploy checks the declared plan. It cannot detect material omitted from the plan. Review the complete release diff for new assets. Binary libraries, extracted details and generated previews require a separate rights decision and are excluded from this plan.

## حدود الاستخدام

تحتاج كل مادة إلى دليل مناسب للاستخدام المقصود. تُراجع الحقائق والصياغة الأصلية بصورة مستقلة عن ملفات المكتبة والصور والهندسة. نجاح التحليل أو وجود رابط عام لا يثبت الإذن. لا يغير السجل ملفات الإنتاج أو روابط التنزيل.

## External tools

- QRCode.js carries its MIT notice in public/qrcode.min.js: https://github.com/davidshimjs/qrcodejs/blob/master/LICENSE
- OpenBoardView 10.0.0: https://github.com/OpenBoardView/OpenBoardView/releases/tag/10.0.0
- TRACE 1.3.3: https://github.com/trace-boardviewer/trace-boardviewer/releases/tag/v1.3.3
- FlexBV: https://pldaniels.com/flexbv6/ is the publisher site. The historical Free 5.3162 archive contains an EULA permitting unchanged free redistribution with its notices and no fee. Preserve the original EULA; verify provenance and intended use before redistribution. Current version terms may differ. The site link does not certify compatibility or grant redistribution rights.

For original content, fill the optional authorship fields in the intake template with the creator or role, creation date, evidence reference and owner attestation. Keep private evidence outside Git. A draft or a matching hash does not prove authorship.

## Release evidence

OpenBoardView 10.0.0 official GitHub asset SHA-256 is 8fa420c325d05b6a032a8324438ff74950783f32a37c862224047445ad2f9c1f, matching the local ZIP. TRACE 1.3.3 official and project release asset metadata both report SHA-256 88a3bace7a3e71cb1e8136561acd4fbb86d8dd8568da6b179bdc46024c8aacd8. The existing FlexBV Free 5.3162 ZIP has SHA-256 fbdc2da6ce71ee06ac86b237bca3d756e895e801d8defae04e8d0528beaf214c. Its bundled historical EULA permits unchanged free redistribution under stated conditions. The old publisher URL redirects to the current FlexBV 6 site; check its current terms separately before use.

## Hash mode

The initial text records use hash_mode utf8-lf, which converts CRLF to LF before hashing UTF-8 bytes. This keeps text records stable across Git checkouts. The default bytes mode hashes exact bytes and is appropriate for binary assets. A source archive must be checked byte-for-byte.

## Collection sources and administrative closure

The owner identified https://t.me/schematicslaptop and https://t.me/biosarchive as collection channels. Their scope and provenance are recorded in scripts/rights/collection-sources.json. These statements do not establish original authorship, per-file provenance or redistribution permission.

The general rights audit is administratively closed. Reopen only for specific new evidence, an identified rights issue or a concrete complaint. Review each actual report independently, record the affected URL, evidence, decision and response, and keep private correspondence outside Git.

Ordinary code, design, performance, SEO and maintenance changes need no rights approval when they introduce no new third-party content. An empty publication plan skips the Python rights check in Predeploy. A nonempty plan is checked independently. Changes to code or styling alone do not enter the content intake. Review new material in the release diff because the plan cannot discover omitted assets.

## Release review

The owner approved the three policy texts for the PCBRLab release after review. The existing terms cover user conduct and submissions, the disclaimer covers technical safety, and Contact provides communication channels. Copyright sets the rights framework, Content Sources describes provenance, and Rights Report explains the reporting steps. Contact links to the report instructions. The approval is recorded in decisions.jsonl for these exact texts and this site. The release was verified with a temporary plan; publication-plan.json remains empty for future work. Approval does not grant rights to library assets.
