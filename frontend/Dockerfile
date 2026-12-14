FROM nginx:1.27-alpine

# Configure nginx to run cleanly as unprivileged user with read-only rootfs support
RUN sed -i -E 's|(/var)?/run/nginx\.pid|/tmp/nginx.pid|g' /etc/nginx/nginx.conf && \
    sed -i '/^user  nginx;/d' /etc/nginx/nginx.conf && \
    chown -R nginx:nginx /var/cache/nginx /var/log/nginx /etc/nginx/conf.d

COPY --chown=nginx:nginx nginx.conf /etc/nginx/conf.d/default.conf
COPY --chown=nginx:nginx public /usr/share/nginx/html

USER nginx
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
