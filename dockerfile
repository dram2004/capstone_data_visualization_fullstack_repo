# want to use the official lightweight python image
FROM python:3.9-slim

# need to allow statements and log messages to immediately appear in the logs
ENV PYTHONUNBUFFERED True

# copy the local code to the container image
ENV APP_HOME /backend_app
WORKDIR $APP_HOME
COPY . ./

# install production dependencies
RUN pip install --no-cache-dir -r requirements.txt 

# run the web service on container startup
# google cloud run sets the $PORT environment variable automatically
CMD exec uvicorn main:backend_app --host 0.0.0.0 --port ${PORT:-8080}