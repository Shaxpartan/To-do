# Username blocklist

This blocklist contains 32,568 unique normalized entries. It is used only for new account registration and admin-created usernames. Existing accounts are grandfathered. New usernames continue to use ASCII English letters, digits and internal spaces (3 letters minimum, 15 characters maximum); task content, project/team names and comments are not filtered.

Matching is case-insensitive, checks the compact username and its space-separated words, and checks common digit substitutions and numeric prefixes/suffixes. It does not scan every arbitrary substring, which helps avoid blocking unrelated names. Lists can overblock words that are ordinary in another language; they do not guarantee detection of every spelling or abusive phrase. The list is indexed, private, and checked in the same database function as existing reserved names.

## Sources

- [LDNOOBWV2](https://github.com/LDNOOBWV2/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words_V2/tree/e2f7430cde6fcc755eca7243d5cf46fc0766ff29), CC0-1.0, all 74 language files. Upstream attribution: [SOURCES.md](https://github.com/LDNOOBWV2/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words_V2/blob/e2f7430cde6fcc755eca7243d5cf46fc0766ff29/SOURCES.md).
- [mod-tc/profanity](https://github.com/mod-tc/profanity/tree/db99278fc4c2e5238a4285558fb072cc21420e04), MIT, English word and canonical forms.
- [be-kind-profanity-filter](https://github.com/vpamrit/be-kind-profanity-filter/tree/059b04d5c7fd2c9cb7c1c623e309c376b02ead92), MIT, Bengali and Hindi dictionaries.
- [deshi-slang](https://github.com/amirulsizan/deshi-slang/tree/47e9bf532b861b1fb73ca22bfa9eff3323d319cb), dataset CC BY 4.0, contributors to the repository, Bengali text and romanized forms.

Changes: lowercase, NFKD accent normalization, exclude non-Latin-script entries and names outside the current username shape/length, remove separators, deduplicate. Native-script usernames are already disallowed by the format validator. This is a derived moderation list, not a verbatim copy of the corpora.

## License notices

### mod-tc/profanity

MIT License

Copyright (c) 2021 Surge AI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


### be-kind-profanity-filter

# MIT License

Copyright (c) 2025 Ayush Jadaun (original AllProfanity)
Copyright (c) 2026 Grassroots Labs Org (be-kind-profanity-filter fork)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE


### deshi-slang

Creative Commons Attribution 4.0 International (CC BY 4.0)

This dataset's content (annotated text examples and dataset files) is released under the Creative Commons Attribution 4.0 International license.

For the full license text, see https://creativecommons.org/licenses/by/4.0/legalcode

When redistributing or using the dataset, please attribute the source repository and list contributors where applicable.

