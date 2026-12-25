import requests
import json
import os

backendURL = "https://api.thilo.scouts.ch/api/"

mainAPIs = [
    "links",
    "start-page",
    "sections"
]

locale = [
    "de",
    "fr",
    "it",
    "en"
]

def checkIfDirExists(dir):
    if not os.path.exists(dir):
        os.makedirs(dir)

for api in mainAPIs:
    for lang in locale:
        url = backendURL + api + "?populate=*&locale=" + lang
        print("Requesting " + url)
        response = requests.get(url)
        data = response.json()["data"]

        # export to subfolder
        workingDir = "exports/"
        checkIfDirExists(workingDir)

        with open(workingDir + api + "-" + lang + ".json", 'w') as outfile:
            json.dump(data, outfile, indent=4)

        print("Done with " + api + "-" + lang + ".json")
    print("Done with " + api)

print("Done with all APIs")
