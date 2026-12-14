# VH Billeder
Upload alle filer til roden af vh-billeder og aktiver GitHub Pages (main / root). Åbn URL i Safari og vælg Føj til hjemmeskærm. Tre hurtige tryk øverst til højre åbner administration. Billeder gemmes i IndexedDB, komprimeret til maks. 1920 pixels. Ingen serverlagring. Sletning af webstedsdata kan slette billeder. Test iframe separat: browserens lagringsregler kan adskille data fra den selvstændige app. Ved udgivelse af ændringer skal CACHE-versionen i sw.js ændres. Opdatering aktiveres automatisk; genindlæsning udskydes under administration eller pause (ved pause genindlæses efter genoptagelse). Første besøg kræver internet.

Version 1.2.0. IndexedDB-navnet er bevaret af hensyn til eksisterende data. Ny URL kan kræve ny installation og separat billedlagring.
