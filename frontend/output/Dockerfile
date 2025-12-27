FROM python:3.12-slim

WORKDIR /app

COPY ./output_public /app

EXPOSE 4180

CMD ["python3", "-m", "http.server", "4180", "--bind", "0.0.0.0"]
